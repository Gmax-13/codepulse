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
import { Branch } from '../src/models/Branch.js';
import { Issue } from '../src/models/Issue.js';
import { RepoTree } from '../src/models/RepoTree.js';
import { WorkflowRun } from '../src/models/WorkflowRun.js';
import { WorkflowJob } from '../src/models/WorkflowJob.js';
import { cleanup, reviewQueue, reviewStatus } from '../src/services/devService.js';
import { structure, structureInsights } from '../src/services/structureService.js';
import { couplingFromCommits } from '../src/services/codeAnalyticsService.js';
import { ciJobs } from '../src/services/ciAnalyticsService.js';

const NOW = new Date('2026-06-15T12:00:00Z');
const d = (iso) => new Date(iso);

let user;
let repo;

beforeAll(async () => {
  await startTestDB();
  user = await User.create({ githubId: 1, username: 'alice', accessToken: encrypt('t') });
  repo = await Repo.create({ userId: user._id, githubRepoId: 1, fullName: 'acme/web', owner: 'acme', name: 'web' });
  const repoId = repo._id;

  const pr = (number, authorLogin, fields = {}) => ({
    repoId, number, title: `PR ${number}`, authorLogin, state: 'open', size: 50,
    createdAt: d('2026-06-01T00:00:00Z'), updatedAt: d('2026-06-10T00:00:00Z'), ...fields,
  });
  await PullRequest.insertMany([
    pr(10, 'bob', { requestedReviewers: ['alice'], updatedAt: d('2026-06-14T00:00:00Z') }),
    pr(11, 'bob', { requestedReviewers: ['alice'], isDraft: true }),
    pr(12, 'alice', { requestedReviewers: ['bob'] }),
    pr(13, 'alice'),
    pr(14, 'alice', { createdAt: d('2026-05-01T00:00:00Z'), updatedAt: d('2026-05-20T00:00:00Z'), size: 900 }),
    pr(15, 'carol', { requestedReviewers: ['dave'], createdAt: d('2026-05-10T00:00:00Z'), updatedAt: d('2026-05-10T00:00:00Z') }),
    pr(9, 'alice', { state: 'merged', headRef: 'feature/done', mergedAt: d('2026-05-02T00:00:00Z') }),
  ]);
  const review = (id, prNumber, reviewerLogin, state) => ({ repoId, githubReviewId: id, prNumber, reviewerLogin, state, submittedAt: d(`2026-06-0${id}T00:00:00Z`) });
  await Review.insertMany([review(1, 12, 'carol', 'CHANGES_REQUESTED'), review(2, 13, 'bob', 'APPROVED')]);

  const branch = (name, ahead, iso, extra = {}) => ({ repoId, name, headSha: name, ahead, behind: 1, lastCommitAt: d(iso), syncedAt: NOW, ...extra });
  await Branch.insertMany([
    branch('main', 0, '2026-06-15T00:00:00Z', { isDefault: true }),
    branch('feature/done', 0, '2026-05-01T00:00:00Z'),
    branch('fix/x', 0, '2026-06-10T00:00:00Z'),
    branch('spike/old', 3, '2026-04-01T00:00:00Z'),
    branch('feature/new', 2, '2026-06-14T00:00:00Z'),
  ]);

  await Issue.insertMany([
    { repoId, number: 1, state: 'open', title: 'Old bug', createdAt: d('2026-01-01T00:00:00Z'), updatedAt: d('2026-02-01T00:00:00Z') },
    { repoId, number: 2, state: 'open', title: 'Fresh', createdAt: d('2026-05-01T00:00:00Z'), updatedAt: d('2026-06-01T00:00:00Z') },
    { repoId, number: 3, state: 'closed', title: 'Done', createdAt: d('2026-01-01T00:00:00Z'), updatedAt: d('2026-01-02T00:00:00Z'), closedAt: d('2026-01-02T00:00:00Z') },
  ]);

  await RepoTree.create({
    repoId, ref: 'main', sha: 't', syncedAt: NOW,
    files: [
      { path: 'src/api/a.js', size: 1000 },
      { path: 'src/api/b.js', size: 500 },
      { path: 'src/ui/App.jsx', size: 3000 },
      { path: 'src/ui/App.test.jsx', size: 400 },
      { path: 'README.md', size: 200 },
      { path: 'package-lock.json', size: 99999 }, // generated: ignored
      { path: 'docs/guide.md', size: 800 },
    ],
  });
  const commit = (sha, authorLogin, iso, paths) => ({
    repoId, sha, authorLogin, date: d(iso), files: paths.map((path) => ({ path, additions: 1, deletions: 0 })),
  });
  await Commit.insertMany([
    ...Array.from({ length: 10 }, (_, i) => commit(`a${i}`, 'alice', `2026-06-0${i % 9 + 1}T10:00:00Z`, ['src/api/a.js'])),
    commit('b1', 'bob', '2026-06-05T10:00:00Z', ['src/api/b.js', 'src/ui/App.jsx']),
    commit('c1', 'carol', '2026-06-06T10:00:00Z', ['src/ui/App.jsx', 'src/ui/App.test.jsx']),
    commit('old', 'dave', '2026-01-01T10:00:00Z', ['docs/guide.md']), // outside a 90-day range
  ]);

  await WorkflowRun.create({ repoId, githubRunId: 1, workflowId: 7, workflowName: 'CI', status: 'completed', conclusion: 'success', createdAt: d('2026-06-01T00:00:00Z'), updatedAt: d('2026-06-01T00:00:00Z') });
  const job = (id, name, sha, attempt, conclusion, durationSec) => ({
    repoId, githubJobId: id, runId: 1, workflowId: 7, name, headSha: sha, runAttempt: attempt, conclusion,
    startedAt: d('2026-06-01T00:00:00Z'), completedAt: d('2026-06-01T00:05:00Z'), durationSec,
  });
  await WorkflowJob.insertMany([
    job(1, 'test', 's1', 1, 'failure', 100),
    job(2, 'test', 's1', 2, 'success', 120), // re-run passed: flaky
    job(3, 'test', 's2', 1, 'success', 110),
    job(4, 'lint', 's1', 1, 'success', 30),
    job(5, 'lint', 's2', 1, 'success', 40),
    job(6, 'test', 's3', 1, 'skipped', 0),
  ]);
});

afterAll(stopTestDB);

describe('review status', () => {
  const base = { authorLogin: 'alice', isDraft: false, requestedReviewers: [], requestedTeams: [] };
  const r = (reviewerLogin, state) => ({ reviewerLogin, state });

  it('derives status from each reviewer’s latest decision', () => {
    expect(reviewStatus({ ...base, isDraft: true }, []).status).toBe('draft');
    expect(reviewStatus(base, [r('bob', 'APPROVED'), r('carol', 'CHANGES_REQUESTED')]).status).toBe('changes-requested');
    expect(reviewStatus(base, [r('bob', 'CHANGES_REQUESTED'), r('bob', 'APPROVED')])).toEqual({ status: 'approved', approvals: 1 });
    expect(reviewStatus(base, [r('bob', 'APPROVED'), r('bob', 'COMMENTED')]).status).toBe('approved'); // comments don't undo
    expect(reviewStatus({ ...base, requestedReviewers: ['bob'] }, [r('bob', 'CHANGES_REQUESTED'), r('bob', 'DISMISSED')]).status).toBe('waiting');
    expect(reviewStatus(base, [r('alice', 'APPROVED')]).status).toBe('needs-reviewers'); // own reviews ignored
  });
});

describe('review queue', () => {
  it('lists what needs the signed-in developer', async () => {
    const q = await reviewQueue({ repoId: repo._id, login: 'alice', now: NOW });
    expect(q.summary).toEqual({ waitingOnYou: 1, yourOpenPrs: 3, changesRequested: 1, readyToMerge: 1, openPrs: 6 });
    expect(q.waitingOnYou.map((p) => p.number)).toEqual([10]); // the draft #11 is excluded
    expect(q.yourPrs.map((p) => [p.number, p.status])).toEqual([
      [12, 'changes-requested'],
      [13, 'approved'],
      [14, 'needs-reviewers'],
    ]);
    expect(q.needsFirstReview.map((p) => p.number)).toEqual([14, 15, 10]); // oldest first
  });
});

describe('cleanup', () => {
  it('finds merged and stale branches, stale and big PRs, idle issues', async () => {
    const c = await cleanup({ repoId: repo._id, now: NOW });
    expect(c.summary).toEqual({ mergedBranches: 2, staleBranches: 1, stalePrs: 2, bigPrs: 1, staleIssues: 1 });
    expect(c.mergedBranches.map((b) => [b.name, b.pr])).toEqual([
      ['feature/done', { number: 9, state: 'merged' }],
      ['fix/x', null],
    ]);
    expect(c.deleteCommand).toBe('git push origin --delete feature/done fix/x');
    expect(c.staleBranches.map((b) => b.name)).toEqual(['spike/old']);
    expect(c.stalePrs.map((p) => p.number)).toEqual([15, 14]);
    expect(c.bigPrs.map((p) => [p.number, p.size])).toEqual([[14, 900]]);
    expect(c.staleIssues.map((i) => i.number)).toEqual([1]);
  });
});

describe('structure', () => {
  const params = () => ({ repoId: repo._id, range: 90, tz: 'UTC', now: NOW });

  it('summarises the root folder and its children', async () => {
    const s = await structure({ ...params(), path: '' });
    expect(s.children.map((c) => [c.name, c.type, c.files, c.bytes])).toEqual([
      ['src', 'dir', 4, 4900],
      ['docs', 'dir', 1, 800],
      ['README.md', 'file', 1, 200],
    ]); // package-lock.json ignored
    expect(s.summary).toMatchObject({ files: 6, bytes: 5900, changes: 14, coldFiles: 2, testFiles: 1, sourceFiles: 3, risk: false });
    expect(s.summary.owners.map((o) => [o.login, o.pct])).toEqual([
      ['alice', 71],
      ['bob', 14],
      ['carol', 14],
    ]);
  });

  it('drills into a folder and flags single-owner risk', async () => {
    const s = await structure({ ...params(), path: 'src' });
    expect(s.breadcrumbs).toEqual([{ name: 'src', path: 'src' }]);
    expect(s.children.map((c) => [c.name, c.changes, c.risk, c.topOwner?.login])).toEqual([
      ['ui', 3, false, 'carol'],
      ['api', 11, true, 'alice'],
    ]);
    expect((await structure({ ...params(), path: 'nope' })).notFound).toBe(true);
  });

  it('computes whole-repo insights and a CODEOWNERS draft', async () => {
    const i = await structureInsights(params());
    expect(i.totals).toMatchObject({ files: 6, coldFiles: 2, coldPct: 33, testFiles: 1, sourceFiles: 3 });
    expect(i.languages.map((l) => [l.name, l.pct])).toEqual([
      ['JavaScript', 83],
      ['Markdown', 17],
    ]);
    expect(i.largestFiles[0]).toEqual({ path: 'src/ui/App.jsx', bytes: 3000 });
    expect(i.hotFolders.map((f) => [f.path, f.changes])).toEqual([
      ['src', 14],
      ['src/api', 11],
      ['src/ui', 3],
    ]);
    expect(i.singleOwnerRisks).toEqual([{ path: 'src/api', files: 2, changes: 11, owner: { login: 'alice', changes: 10, pct: 91 } }]);
    expect(i.tests).toEqual([{ folder: 'src', sourceFiles: 3, testFiles: 1, ratio: 0.33 }]);
    expect(i.codeowners.split('\n')).toEqual(expect.arrayContaining(['* @alice', '/src/ @alice']));
  });

  it('reports when no file tree has been synced', async () => {
    const other = await Repo.create({ userId: user._id, githubRepoId: 2, fullName: 'acme/x', owner: 'acme', name: 'x' });
    expect(await structure({ repoId: other._id, range: 30, tz: 'UTC', now: NOW })).toEqual({ available: false });
  });
});

describe('change coupling', () => {
  it('finds files that change together', () => {
    const pairs = couplingFromCommits([['a', 'b'], ['a', 'b'], ['b', 'a', 'c'], ['a'], ['c', 'd']]);
    expect(pairs).toEqual([{ a: 'a', b: 'b', count: 3, confidence: 100 }]); // a-c, b-c, c-d below 3 co-changes
  });

  it('ignores generated files and huge commits', () => {
    const lock = Array.from({ length: 3 }, () => ['src/x.js', 'package-lock.json']);
    const huge = Array.from({ length: 3 }, () => Array.from({ length: 30 }, (_, i) => `f${i}.js`));
    expect(couplingFromCommits([...lock, ...huge])).toEqual([]);
  });
});

describe('CI jobs', () => {
  it('detects flaky jobs and ranks slow and expensive ones', async () => {
    const j = await ciJobs({ repoId: repo._id, range: 30, tz: 'UTC', now: NOW });
    expect(j.summary).toEqual({ jobs: 2, flakyJobs: 1, totalMinutes: 7 });
    expect(j.flaky).toHaveLength(1);
    expect(j.flaky[0]).toMatchObject({ workflowName: 'CI', name: 'test', flakyCommits: 1, commits: 2, flakeRate: 50 });
    expect(j.slowest.map((x) => [x.name, x.avgSec, x.p90Sec])).toEqual([
      ['test', 110, 120],
      ['lint', 35, 40],
    ]);
    expect(j.minutes.map((x) => [x.name, x.totalMinutes, x.pct])).toEqual([
      ['test', 6, 86],
      ['lint', 1, 14],
    ]);
  });
});

describe('HTTP', () => {
  it('serves the developer endpoints', async () => {
    const app = createApp();
    const cookie = `cp_session=${signSession(user.id)}`;
    const queue = await request(app).get(`/api/analytics/review-queue?repoId=${repo.id}`).set('Cookie', cookie).expect(200);
    expect(queue.body.login).toBe('alice');
    for (const name of ['cleanup', 'structure-insights', 'ci-jobs', 'change-coupling']) {
      await request(app).get(`/api/analytics/${name}?repoId=${repo.id}&range=90`).set('Cookie', cookie).expect(200);
    }
    const sub = await request(app).get(`/api/analytics/structure?repoId=${repo.id}&range=90&path=src/api`).set('Cookie', cookie).expect(200);
    expect(sub.body.children.map((c) => c.name)).toEqual(['a.js', 'b.js']);
  });
});
