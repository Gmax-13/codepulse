import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDB, stopTestDB } from './helpers/db.js';
import { createApp } from '../src/app.js';
import { signSession } from '../src/middleware/auth.js';
import { encrypt } from '../src/services/cryptoService.js';
import { User } from '../src/models/User.js';
import { Repo } from '../src/models/Repo.js';
import { Commit } from '../src/models/Commit.js';
import { PullRequest } from '../src/models/PullRequest.js';
import { Review } from '../src/models/Review.js';
import { WorkflowRun } from '../src/models/WorkflowRun.js';
import { WorkflowJob } from '../src/models/WorkflowJob.js';
import { Workflow } from '../src/models/Workflow.js';
import { Release } from '../src/models/Release.js';
import { Branch } from '../src/models/Branch.js';
import { CommitGraph } from '../src/models/CommitGraph.js';
import * as analytics from '../src/services/analyticsService.js';
import * as ci from '../src/services/ciAnalyticsService.js';
import * as code from '../src/services/codeAnalyticsService.js';
import { jobNameMatches, parseWorkflowJobs } from '../src/utils/workflowParser.js';

const NOW = new Date('2026-06-15T12:00:00Z'); // Monday; 30-day range starts 2026-05-16T12:00Z
const d = (iso) => new Date(iso);

let user;
let repo;
let otherRepo;
let params;

beforeAll(async () => {
  await startTestDB();
  user = await User.create({ githubId: 1, username: 'alice', accessToken: encrypt('t') });
  repo = await Repo.create({ userId: user._id, githubRepoId: 1, fullName: 'acme/web', owner: 'acme', name: 'web' });
  otherRepo = await Repo.create({ userId: user._id, githubRepoId: 2, fullName: 'acme/other', owner: 'acme', name: 'other' });
  params = { repoId: repo._id, range: 30, tz: 'UTC', now: NOW };

  const pr = (number, fields) => ({ repoId: repo._id, number, title: `PR ${number}`, authorLogin: 'alice', state: 'merged', updatedAt: fields.createdAt, ...fields });
  await PullRequest.insertMany([
    // phases 2h + 3h + 5h = 10h
    pr(1, { createdAt: d('2026-06-01T00:00:00Z'), firstReviewAt: d('2026-06-01T02:00:00Z'), mergedAt: d('2026-06-01T10:00:00Z'), size: 30 }),
    // reviewed, never approved: 4h + 20h + 0 = 24h
    pr(2, { createdAt: d('2026-06-02T00:00:00Z'), firstReviewAt: d('2026-06-02T04:00:00Z'), mergedAt: d('2026-06-03T00:00:00Z'), size: 120 }),
    // never reviewed: 20h + 0 + 0
    pr(3, { createdAt: d('2026-06-05T00:00:00Z'), mergedAt: d('2026-06-05T20:00:00Z'), size: 50 }),
    // approval only after merge (ignored): 1h + 1h + 0 = 2h
    pr(5, { createdAt: d('2026-06-07T00:00:00Z'), firstReviewAt: d('2026-06-07T01:00:00Z'), mergedAt: d('2026-06-07T02:00:00Z'), size: 400 }),
    // still open: excluded
    pr(4, { state: 'open', createdAt: d('2026-06-06T00:00:00Z'), size: 10 }),
  ]);
  await Review.insertMany([
    { repoId: repo._id, githubReviewId: 1, prNumber: 1, reviewerLogin: 'bob', state: 'COMMENTED', submittedAt: d('2026-06-01T02:00:00Z') },
    { repoId: repo._id, githubReviewId: 2, prNumber: 1, reviewerLogin: 'bob', state: 'APPROVED', submittedAt: d('2026-06-01T05:00:00Z') },
    { repoId: repo._id, githubReviewId: 3, prNumber: 2, reviewerLogin: 'bob', state: 'CHANGES_REQUESTED', submittedAt: d('2026-06-02T04:00:00Z') },
    { repoId: repo._id, githubReviewId: 4, prNumber: 5, reviewerLogin: 'bob', state: 'APPROVED', submittedAt: d('2026-06-07T03:00:00Z') },
    // Same PR number in another repo: must not leak into this repo's PR #1.
    { repoId: otherRepo._id, githubReviewId: 99, prNumber: 1, reviewerLogin: 'eve', state: 'APPROVED', submittedAt: d('2026-06-01T01:00:00Z') },
  ]);

  const run = (id, workflowId, name, status, conclusion, iso, durationSec) => ({
    repoId: repo._id, githubRunId: id, workflowId, workflowName: name, status, conclusion,
    createdAt: d(iso), updatedAt: d(iso), runStartedAt: d(iso), durationSec,
  });
  await WorkflowRun.insertMany([
    run(1, 7, 'CI', 'completed', 'success', '2026-06-10T00:00:00Z', 300),
    run(2, 7, 'CI', 'completed', 'failure', '2026-06-11T00:00:00Z', 600),
    run(3, 7, 'CI', 'completed', 'cancelled', '2026-06-12T00:00:00Z', 60),
    run(4, 8, 'Deploy', 'completed', 'success', '2026-06-12T00:00:00Z', 120),
    run(5, 7, 'CI', 'in_progress', null, '2026-06-14T00:00:00Z', null),
    run(6, 7, 'CI', 'completed', 'success', '2026-04-01T00:00:00Z', 999), // outside range
  ]);

  await Workflow.create({
    repoId: repo._id, githubWorkflowId: 7, name: 'CI', path: '.github/workflows/ci.yml', syncedAt: NOW,
    jobs: [
      { id: 'lint', name: 'Lint', needs: [] },
      { id: 'test', name: 'test', needs: ['lint'] },
      { id: 'deploy', name: 'deploy', needs: ['test'] },
    ],
  });
  const job = (id, name, conclusion, durationSec) => ({
    repoId: repo._id, githubJobId: id, runId: 1, workflowId: 7, name, conclusion,
    startedAt: d('2026-06-10T00:00:00Z'), completedAt: d('2026-06-10T00:10:00Z'), durationSec,
  });
  await WorkflowJob.insertMany([
    job(1, 'Lint', 'success', 60),
    job(2, 'test (18.x)', 'success', 100),
    job(3, 'test (20.x)', 'failure', 140),
    job(4, 'deploy', 'skipped', 0), // skipped: no stats
    job(5, 'unrelated', 'success', 10),
  ]);

  await Release.insertMany([
    { repoId: repo._id, githubReleaseId: 1, tagName: 'v1.0.0', publishedAt: d('2026-06-01T00:00:00Z') },
    { repoId: repo._id, githubReleaseId: 2, tagName: 'v1.1.0', publishedAt: d('2026-06-11T00:00:00Z') },
    { repoId: repo._id, githubReleaseId: 3, tagName: 'v0.9.0', publishedAt: d('2026-04-01T00:00:00Z') }, // outside range
  ]);

  await Commit.insertMany([
    { repoId: repo._id, sha: 'c1', authorLogin: 'alice', date: d('2026-06-01T00:00:00Z'), files: [{ path: 'src/a.js', additions: 10, deletions: 2 }, { path: 'package-lock.json', additions: 500, deletions: 500 }] },
    { repoId: repo._id, sha: 'c2', authorLogin: 'bob', date: d('2026-06-02T00:00:00Z'), files: [{ path: 'src/a.js', additions: 1, deletions: 1 }, { path: 'src/b.js', additions: 3, deletions: 0 }] },
    { repoId: repo._id, sha: 'c3', authorLogin: 'bob', date: d('2026-06-03T00:00:00Z'), files: [{ path: 'dist/bundle.js', additions: 900, deletions: 0 }] },
    { repoId: repo._id, sha: 'c4', authorLogin: 'bob', date: d('2026-06-04T00:00:00Z') }, // synced before file tracking
  ]);

  const branch = (name, iso, extra = {}) => ({
    repoId: repo._id, name, headSha: `${name}-sha`, lastCommitAt: d(iso), ahead: 2, behind: 1, syncedAt: NOW, ...extra,
  });
  await Branch.insertMany([
    branch('old-spike', '2026-04-01T00:00:00Z'),
    branch('main', '2026-06-14T00:00:00Z', { isDefault: true, ahead: 0, behind: 0 }),
    branch('feat', '2026-06-10T00:00:00Z'),
  ]);

  await CommitGraph.create({
    repoId: repo._id, defaultBranch: 'main', syncedAt: NOW,
    heads: [{ name: 'main', oid: 'b' }],
    commits: [
      { oid: 'b', parents: ['a'], message: 'second', committedAt: d('2026-06-02T00:00:00Z') },
      { oid: 'a', parents: [], message: 'first', committedAt: d('2026-06-01T00:00:00Z') },
    ],
  });
});

afterAll(stopTestDB);

describe('PR flow', () => {
  it('splits cycle time into phases that add up to it', async () => {
    const { summary, trend } = await analytics.prFlow(params);
    expect(summary).toEqual({
      count: 4,
      waitingForReview: 6.8, // (2 + 4 + 20 + 1) / 4 = 6.75
      inReview: 6, //          (3 + 20 + 0 + 1) / 4
      waitingToMerge: 1.3, //  (5 + 0 + 0 + 0) / 4 = 1.25
      unreviewedPct: 25,
    });
    // Unrounded phases sum to the average cycle time (14h).
    expect(6.75 + 6 + 1.25).toBe((await analytics.prCycleTime(params)).summary.avgHours);
    expect(trend.find((w) => w.week === '2026-06-01').count).toBe(4);
  });

  it('pr-size-vs-cycle returns one point per merged PR, newest merge first', async () => {
    const { data } = await analytics.prSizeVsCycle(params);
    expect(data.map((p) => [p.number, p.size, p.hours])).toEqual([
      [5, 400, 2],
      [3, 50, 20],
      [2, 120, 24],
      [1, 30, 10],
    ]);
  });
});

describe('CI & delivery', () => {
  it('ci-health computes pass rate (excluding cancelled) and durations', async () => {
    const { summary, trend, workflows } = await ci.ciHealth(params);
    expect(summary).toEqual({ runs: 4, passRate: 66.7, avgDurationSec: 270, p90DurationSec: 600 });
    expect(trend.find((w) => w.week === '2026-06-08')).toEqual({ week: '2026-06-08', passed: 2, failed: 1, other: 1, passRate: 66.7 });
    expect(workflows).toEqual([
      { workflowId: 7, name: 'CI', runs: 3, passRate: 50, avgDurationSec: 320 },
      { workflowId: 8, name: 'Deploy', runs: 1, passRate: 100, avgDurationSec: 120 },
    ]);
  });

  it('workflow-graphs attaches job stats, combining matrix entries', async () => {
    const { workflows } = await ci.workflowGraphs(params);
    expect(workflows).toHaveLength(1);
    const [wf] = workflows;
    expect(wf.jobs.map((j) => [j.id, j.needs, j.stats])).toEqual([
      ['lint', [], { runs: 1, passRate: 100, avgDurationSec: 60 }],
      ['test', ['lint'], { runs: 2, passRate: 50, avgDurationSec: 120 }],
      ['deploy', ['test'], null],
    ]);
  });

  it('releases counts releases in range and the average gap', async () => {
    const { summary, data } = await ci.releases(params);
    expect(summary).toEqual({ count: 2, avgDaysBetween: 10 });
    expect(data.map((r) => r.tagName)).toEqual(['v1.0.0', 'v1.1.0']);
  });
});

describe('code & branches', () => {
  it('hotspots rank files by commits, excluding lockfiles and build output', async () => {
    const { data, coverage } = await code.hotspots(params);
    expect(data).toEqual([
      { path: 'src/a.js', commits: 2, churn: 14, authors: 2 },
      { path: 'src/b.js', commits: 1, churn: 3, authors: 1 },
    ]);
    expect(coverage).toEqual({ commitsWithFiles: 3, commits: 4 });
  });

  it('branches lists default first, then most recent, flagging stale ones', async () => {
    const { defaultBranch, summary, data } = await code.branches(params);
    expect(defaultBranch).toBe('main');
    expect(summary).toEqual({ total: 3, stale: 1 });
    expect(data.map((b) => [b.name, b.isStale])).toEqual([
      ['main', false],
      ['feat', false],
      ['old-spike', true],
    ]);
  });

  it('commit-graph returns the stored snapshot', async () => {
    const graph = await code.commitGraph(params);
    expect(graph.defaultBranch).toBe('main');
    expect(graph.commits.map((c) => c.oid)).toEqual(['b', 'a']);
    expect(await code.commitGraph({ ...params, repoId: otherRepo._id })).toMatchObject({ commits: [] });
  });

  it('new endpoints are served over HTTP with ownership checks', async () => {
    const app = createApp();
    const cookie = `cp_session=${signSession(user.id)}`;
    for (const name of ['pr-flow', 'pr-size-vs-cycle', 'ci-health', 'workflow-graphs', 'releases', 'hotspots', 'branches', 'commit-graph']) {
      await request(app).get(`/api/analytics/${name}?repoId=${repo.id}&range=90`).set('Cookie', cookie).expect(200);
    }
    const stranger = await User.create({ githubId: 3, username: 'eve', accessToken: encrypt('t') });
    await request(app).get(`/api/analytics/branches?repoId=${repo.id}`).set('Cookie', `cp_session=${signSession(stranger.id)}`).expect(404);
  });
});

describe('workflow YAML parsing', () => {
  it('reads jobs, display names and needs', () => {
    const { jobs, parseError } = parseWorkflowJobs(`
on: push
jobs:
  build:
    name: Build app
    runs-on: ubuntu-latest
  test:
    name: Test \${{ matrix.node }}
    needs: build
  deploy:
    needs: [build, test, missing-job]
`);
    expect(parseError).toBeNull();
    expect(jobs).toEqual([
      { id: 'build', name: 'Build app', needs: [] },
      { id: 'test', name: 'test', needs: ['build'] }, // expression in name → falls back to id
      { id: 'deploy', name: 'deploy', needs: ['build', 'test'] }, // unknown job ignored
    ]);
  });

  it('reports invalid or missing workflow files', () => {
    expect(parseWorkflowJobs('jobs: [unclosed').parseError).toMatch(/Invalid YAML/);
    expect(parseWorkflowJobs('on: push').parseError).toBe('No jobs found');
    expect(parseWorkflowJobs(null).parseError).toMatch(/could not be read/);
  });

  it('matches matrix and reusable-workflow job names', () => {
    const job = { id: 'test', name: 'Test' };
    expect(jobNameMatches('Test', job)).toBe(true);
    expect(jobNameMatches('Test (18.x, ubuntu)', job)).toBe(true);
    expect(jobNameMatches('test / unit', job)).toBe(true);
    expect(jobNameMatches('Testing', job)).toBe(false);
  });
});
