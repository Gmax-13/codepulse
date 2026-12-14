import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { startTestDB, clearTestDB, stopTestDB } from './helpers/db.js';

vi.mock('../src/services/githubService.js', () => ({
  createClient: vi.fn(() => ({})),
  getRepository: vi.fn(),
  fetchCommitList: vi.fn(),
  fetchCommitDetails: vi.fn(),
  fetchUpdatedPullNumbers: vi.fn(),
  fetchPullWithReviews: vi.fn(),
  fetchIssues: vi.fn(),
  fetchWorkflows: vi.fn(),
  fetchWorkflowRuns: vi.fn(),
  fetchRunJobs: vi.fn(),
  fetchReleases: vi.fn(),
  fetchBranches: vi.fn(),
  fetchBranchHistories: vi.fn(),
  fetchRepoTree: vi.fn(),
}));

const github = await import('../src/services/githubService.js');
const realGithub = await vi.importActual('../src/services/githubService.js');
const { syncRepository, SYNC_WINDOW_DAYS } = await import('../src/services/syncService.js');
const { createApp } = await import('../src/app.js');
const { signSession } = await import('../src/middleware/auth.js');
const { encrypt } = await import('../src/services/cryptoService.js');
const { User } = await import('../src/models/User.js');
const { Repo } = await import('../src/models/Repo.js');
const { Commit } = await import('../src/models/Commit.js');
const { PullRequest } = await import('../src/models/PullRequest.js');
const { Review } = await import('../src/models/Review.js');
const { Issue } = await import('../src/models/Issue.js');
const { Workflow } = await import('../src/models/Workflow.js');
const { WorkflowRun } = await import('../src/models/WorkflowRun.js');
const { WorkflowJob } = await import('../src/models/WorkflowJob.js');
const { Release } = await import('../src/models/Release.js');
const { Branch } = await import('../src/models/Branch.js');
const { CommitGraph } = await import('../src/models/CommitGraph.js');
const { RepoTree } = await import('../src/models/RepoTree.js');

const NOW = new Date('2026-06-15T12:00:00Z');
const d = (iso) => new Date(iso);

const commits = [
  { sha: 'aaa', authorLogin: 'alice', authorName: 'Alice', date: d('2026-06-01T10:00:00Z') },
  { sha: 'bbb', authorLogin: null, authorName: 'Bob Local', date: d('2026-06-02T10:00:00Z') },
];

const pr = (overrides = {}) => ({
  number: 1,
  title: 'Add feature',
  authorLogin: 'alice',
  state: 'open',
  createdAt: d('2026-06-01T00:00:00Z'),
  updatedAt: d('2026-06-01T00:00:00Z'),
  mergedAt: null,
  closedAt: null,
  additions: 30,
  deletions: 10,
  ...overrides,
});

const review = (id, login, iso) => ({
  githubReviewId: id,
  prNumber: 1,
  reviewerLogin: login,
  state: 'COMMENTED',
  submittedAt: d(iso),
});

let user;
let repo;

function mockGitHub({ pull = pr(), reviews = [review(10, 'alice', '2026-06-01T01:00:00Z'), review(11, 'bob', '2026-06-01T05:00:00Z')] } = {}) {
  github.fetchCommitList.mockResolvedValue(commits);
  github.fetchCommitDetails.mockImplementation(async (_c, _o, _r, sha) =>
    sha === 'aaa'
      ? { additions: 5, deletions: 1, files: [{ path: 'src/app.js', additions: 5, deletions: 1 }] }
      : { additions: 2, deletions: 0, files: [] }
  );
  github.fetchWorkflows.mockResolvedValue([]);
  github.fetchWorkflowRuns.mockResolvedValue([]);
  github.fetchRunJobs.mockResolvedValue([]);
  github.fetchReleases.mockResolvedValue([]);
  github.fetchBranches.mockResolvedValue({ defaultBranch: null, branches: [] });
  github.fetchBranchHistories.mockResolvedValue([]);
  github.fetchRepoTree.mockResolvedValue(null);
  github.fetchUpdatedPullNumbers.mockResolvedValue([pull.number]);
  github.fetchPullWithReviews.mockResolvedValue({ pullRequest: pull, reviews });
  github.fetchIssues.mockResolvedValue([
    { number: 5, title: 'Bug', authorLogin: 'carol', state: 'open', createdAt: d('2026-06-03T00:00:00Z'), updatedAt: d('2026-06-03T00:00:00Z'), closedAt: null, labels: ['bug'] },
  ]);
}

beforeAll(startTestDB);
afterAll(stopTestDB);
beforeEach(async () => {
  await clearTestDB();
  vi.clearAllMocks();
  user = await User.create({ githubId: 1, username: 'alice', accessToken: encrypt('token') });
  repo = await Repo.create({ userId: user._id, githubRepoId: 99, fullName: 'acme/web', owner: 'acme', name: 'web' });
  mockGitHub();
});

describe('syncRepository', () => {
  it('stores commits, PRs, reviews and issues and marks the repo completed', async () => {
    const result = await syncRepository(repo._id, 'token', NOW);

    expect(result.counts).toMatchObject({ commits: 2, pullRequests: 1, issues: 1 });
    expect(await Commit.findOne({ sha: 'aaa' }).lean()).toMatchObject({ authorLogin: 'alice', additions: 5, deletions: 1 });
    expect(await Commit.findOne({ sha: 'bbb' }).lean()).toMatchObject({ authorLogin: null, authorName: 'Bob Local' });

    const storedPr = await PullRequest.findOne({ number: 1 }).lean();
    expect(storedPr.size).toBe(40);
    // alice's reply on her own PR is ignored; bob's review is the first real review.
    expect(storedPr.firstReviewAt).toEqual(d('2026-06-01T05:00:00Z'));
    expect(storedPr.reviewCount).toBe(1);
    expect(await Review.countDocuments()).toBe(2);
    expect(await Issue.countDocuments()).toBe(1);

    const updated = await Repo.findById(repo._id);
    expect(updated.syncStatus).toBe('completed');
    expect(updated.lastSyncedAt).toEqual(NOW);
    expect(updated.lastSyncError).toBeNull();
  });

  it('first sync fetches a one-year window', async () => {
    await syncRepository(repo._id, 'token', NOW);
    const windowStart = new Date(NOW.getTime() - 365 * 86_400_000);
    expect(SYNC_WINDOW_DAYS).toBe(365);
    expect(github.fetchCommitList.mock.calls[0][3]).toEqual(windowStart);
    expect(github.fetchIssues.mock.calls[0][3]).toEqual(windowStart);
  });

  it('runs a full sync when the last sync covered a shorter window', async () => {
    await Repo.updateOne({ _id: repo._id }, { lastSyncedAt: new Date(NOW.getTime() - 86_400_000), syncWindowDays: 90 });
    const result = await syncRepository(repo._id, 'token', NOW);
    expect(result.incremental).toBe(false);
    expect(github.fetchIssues.mock.calls[0][3]).toEqual(new Date(NOW.getTime() - 365 * 86_400_000));
    expect((await Repo.findById(repo._id)).syncWindowDays).toBe(365);
  });

  it('keeps commits saved before a sync is cut off by an error', async () => {
    github.fetchCommitDetails.mockImplementation(async (_c, _o, _r, sha) => {
      if (sha === 'bbb') throw new Error('rate limited');
      return { additions: 1, deletions: 0, files: [] };
    });
    // Batches of 200: put 'aaa' alone in an earlier batch by listing 200 other commits first.
    const filler = Array.from({ length: 199 }, (_, i) => ({ sha: `f${i}`, authorLogin: 'a', authorName: 'A', date: d('2026-06-01T00:00:00Z') }));
    github.fetchCommitList.mockResolvedValue([commits[0], ...filler, commits[1]]);
    await expect(syncRepository(repo._id, 'token', NOW)).rejects.toThrow('rate limited');
    expect(await Commit.countDocuments({ repoId: repo._id })).toBe(200); // first batch kept
  });

  it('re-syncing is idempotent and only fetches stats for new commits', async () => {
    await syncRepository(repo._id, 'token', NOW);
    await syncRepository(repo._id, 'token', new Date(NOW.getTime() + 60_000));

    expect(await Commit.countDocuments()).toBe(2);
    expect(await PullRequest.countDocuments()).toBe(1);
    expect(await Review.countDocuments()).toBe(2);
    expect(await Issue.countDocuments()).toBe(1);
    expect(github.fetchCommitDetails).toHaveBeenCalledTimes(2); // not 4
  });

  it('incremental sync asks GitHub only for PRs/issues updated since the last sync (1h overlap)', async () => {
    await syncRepository(repo._id, 'token', NOW);
    const later = new Date(NOW.getTime() + 2 * 86_400_000);
    const result = await syncRepository(repo._id, 'token', later);

    const expectedSince = new Date(NOW.getTime() - 3_600_000);
    expect(result.incremental).toBe(true);
    expect(github.fetchUpdatedPullNumbers.mock.calls[1][3]).toEqual(expectedSince);
    expect(github.fetchIssues.mock.calls[1][3]).toEqual(expectedSince);
  });

  it('refreshes PR state when a PR is merged after the previous sync', async () => {
    await syncRepository(repo._id, 'token', NOW);
    mockGitHub({ pull: pr({ state: 'merged', mergedAt: d('2026-06-10T00:00:00Z'), closedAt: d('2026-06-10T00:00:00Z') }) });
    await syncRepository(repo._id, 'token', new Date(NOW.getTime() + 60_000));

    const stored = await PullRequest.findOne({ number: 1 }).lean();
    expect(stored.state).toBe('merged');
    expect(stored.mergedAt).toEqual(d('2026-06-10T00:00:00Z'));
  });

  it('rejects a concurrent sync of the same repository', async () => {
    await Repo.updateOne({ _id: repo._id }, { syncStatus: 'syncing', syncStartedAt: NOW });
    await expect(syncRepository(repo._id, 'token', NOW)).rejects.toMatchObject({ status: 409, code: 'SYNC_IN_PROGRESS' });
    expect(github.fetchCommitList).not.toHaveBeenCalled();
  });

  it('takes over a stale lock from a crashed sync', async () => {
    await Repo.updateOne({ _id: repo._id }, { syncStatus: 'syncing', syncStartedAt: new Date(NOW.getTime() - 40 * 60_000) });
    await expect(syncRepository(repo._id, 'token', NOW)).resolves.toBeDefined();
  });

  it('marks the repo failed and keeps existing data when GitHub errors', async () => {
    await syncRepository(repo._id, 'token', NOW);
    github.fetchIssues.mockRejectedValueOnce(new Error('GitHub exploded'));

    await expect(syncRepository(repo._id, 'token', new Date(NOW.getTime() + 60_000))).rejects.toThrow('GitHub exploded');

    const failed = await Repo.findById(repo._id);
    expect(failed.syncStatus).toBe('failed');
    expect(failed.lastSyncError).toBe('GitHub exploded');
    expect(failed.lastSyncedAt).toEqual(NOW); // last *successful* sync is preserved
    expect(await Commit.countDocuments()).toBe(2);
    expect(await Issue.countDocuments()).toBe(1);
  });
});

describe('syncRepository: files, CI, releases and branches', () => {
  const later = new Date(NOW.getTime() + 60_000);

  it('backfills file data for commits stored before file tracking existed', async () => {
    await Commit.create({ repoId: repo._id, sha: 'aaa', date: d('2026-06-01T10:00:00Z') }); // legacy: no files field
    await syncRepository(repo._id, 'token', NOW);

    expect(github.fetchCommitDetails).toHaveBeenCalledTimes(2);
    expect((await Commit.findOne({ sha: 'aaa' }).lean()).files).toEqual([{ path: 'src/app.js', additions: 5, deletions: 1 }]);
    expect((await Commit.findOne({ sha: 'bbb' }).lean()).files).toEqual([]); // empty list still counts as synced
  });

  it('stores workflows, runs and jobs, fetching jobs once per completed run', async () => {
    github.fetchWorkflows.mockResolvedValue([
      {
        githubWorkflowId: 7,
        name: 'CI',
        path: '.github/workflows/ci.yml',
        state: 'active',
        yamlText: 'on: push\njobs:\n  lint:\n    runs-on: ubuntu-latest\n  test:\n    needs: lint\n    runs-on: ubuntu-latest\n',
      },
    ]);
    const run = (id, status, conclusion, iso) => ({
      githubRunId: id, workflowId: 7, workflowName: 'CI', event: 'push', branch: 'main', status, conclusion,
      createdAt: d(iso), updatedAt: d(iso), runStartedAt: d(iso), durationSec: status === 'completed' ? 300 : null,
    });
    github.fetchWorkflowRuns.mockResolvedValue([run(1, 'completed', 'success', '2026-06-10T00:00:00Z'), run(2, 'in_progress', null, '2026-06-11T00:00:00Z')]);
    github.fetchRunJobs.mockImplementation(async (_c, _o, _r, runId) => [
      { githubJobId: runId * 10, runId, name: 'lint', conclusion: 'success', startedAt: d('2026-06-10T00:00:00Z'), completedAt: d('2026-06-10T00:01:00Z'), durationSec: 60 },
    ]);

    const result = await syncRepository(repo._id, 'token', NOW);
    expect(result.counts).toMatchObject({ workflows: 1, workflowRuns: 2 });
    expect(github.fetchRunJobs).toHaveBeenCalledTimes(1); // the in-progress run has no final jobs yet
    expect((await Workflow.findOne().lean()).jobs).toEqual([
      { id: 'lint', name: 'lint', needs: [] },
      { id: 'test', name: 'test', needs: ['lint'] },
    ]);
    expect(await WorkflowJob.countDocuments()).toBe(1);
    expect((await WorkflowRun.findOne({ githubRunId: 1 }).lean()).jobsSynced).toBe(true);

    await syncRepository(repo._id, 'token', later);
    expect(github.fetchRunJobs).toHaveBeenCalledTimes(1); // not fetched again

    github.fetchWorkflows.mockResolvedValue([]); // workflow file deleted on GitHub
    await syncRepository(repo._id, 'token', new Date(later.getTime() + 60_000));
    expect(await Workflow.countDocuments()).toBe(0);
    expect(await WorkflowRun.countDocuments()).toBe(2); // run history is kept
  });

  it('stores releases', async () => {
    github.fetchReleases.mockResolvedValue([
      { githubReleaseId: 1, tagName: 'v1.0.0', name: 'v1', isPrerelease: false, publishedAt: d('2026-06-01T00:00:00Z') },
    ]);
    await syncRepository(repo._id, 'token', NOW);
    expect(await Release.countDocuments({ repoId: repo._id, tagName: 'v1.0.0' })).toBe(1);
  });

  it('replaces the branch snapshot and builds the commit graph from the most active branches', async () => {
    const branch = (name, iso, extra = {}) => ({
      name, isDefault: false, headSha: `${name}-head`, lastCommitAt: d(iso), lastCommitAuthor: 'alice', ahead: 1, behind: 2, ...extra,
    });
    const main = branch('main', '2026-06-14T00:00:00Z', { isDefault: true, ahead: 0, behind: 0 });
    const feat = branch('feat', '2026-06-12T00:00:00Z');
    const old = branch('old', '2026-03-01T00:00:00Z');
    github.fetchBranches.mockResolvedValue({ defaultBranch: 'main', branches: [old, main, feat] });
    const c = (oid, parents) => ({ oid, parents, message: oid, authorLogin: 'alice', authorName: 'Alice', committedAt: d('2026-06-10T00:00:00Z') });
    github.fetchBranchHistories.mockResolvedValue([
      { name: 'main', commits: [c('main-head', ['base']), c('base', [])] },
      { name: 'feat', commits: [c('feat-head', ['base']), c('base', [])] },
      { name: 'old', commits: [c('old-head', ['base'])] },
    ]);

    await syncRepository(repo._id, 'token', NOW);

    expect(await Branch.countDocuments()).toBe(3);
    const specs = github.fetchBranchHistories.mock.calls[0][3];
    expect(specs).toEqual([
      { name: 'main', depth: 40 },
      { name: 'feat', depth: 15 },
      { name: 'old', depth: 15 },
    ]);
    const graph = await CommitGraph.findOne({ repoId: repo._id }).lean();
    expect(graph.defaultBranch).toBe('main');
    expect(graph.commits.map((x) => x.oid).sort()).toEqual(['base', 'feat-head', 'main-head', 'old-head']); // de-duplicated
    expect(graph.heads).toContainEqual({ name: 'feat', oid: 'feat-head' });

    github.fetchBranches.mockResolvedValue({ defaultBranch: 'main', branches: [main, feat] }); // 'old' deleted on GitHub
    await syncRepository(repo._id, 'token', later);
    expect((await Branch.find().lean()).map((b) => b.name).sort()).toEqual(['feat', 'main']);
    expect(await CommitGraph.countDocuments()).toBe(1);
  });
});

describe('syncRepository: review queue, CI attempts and file tree', () => {
  const later = new Date(NOW.getTime() + 60_000);

  it('re-fetches open PRs every sync, even if GitHub reports no update', async () => {
    await syncRepository(repo._id, 'token', NOW); // PR #1 stored as open
    github.fetchUpdatedPullNumbers.mockResolvedValue([]); // nothing "updated" since
    github.fetchPullWithReviews.mockResolvedValue({ pullRequest: pr({ requestedReviewers: ['carol'], isDraft: true }), reviews: [] });
    await syncRepository(repo._id, 'token', later);
    expect(github.fetchPullWithReviews).toHaveBeenLastCalledWith(expect.anything(), 'acme', 'web', 1);
    expect(await PullRequest.findOne({ number: 1 }).lean()).toMatchObject({ requestedReviewers: ['carol'], isDraft: true });
  });

  it('re-fetches jobs when a run is re-run (new attempt)', async () => {
    const run = (attempt) => ({
      githubRunId: 1, workflowId: 7, workflowName: 'CI', event: 'push', branch: 'main', status: 'completed',
      conclusion: 'success', createdAt: d('2026-06-10T00:00:00Z'), updatedAt: d('2026-06-10T00:00:00Z'),
      runStartedAt: d('2026-06-10T00:00:00Z'), durationSec: 60, headSha: 'abc', runAttempt: attempt,
    });
    github.fetchWorkflowRuns.mockResolvedValue([run(1)]);
    await syncRepository(repo._id, 'token', NOW);
    await syncRepository(repo._id, 'token', later);
    expect(github.fetchRunJobs).toHaveBeenCalledTimes(1); // unchanged run: not fetched again

    github.fetchWorkflowRuns.mockResolvedValue([run(2)]); // someone pressed "Re-run"
    await syncRepository(repo._id, 'token', new Date(later.getTime() + 60_000));
    expect(github.fetchRunJobs).toHaveBeenCalledTimes(2);
    expect(await WorkflowRun.findOne({ githubRunId: 1 }).lean()).toMatchObject({ jobsVersion: 2, jobsAttempt: 2 });
  });

  it('stores the default branch file tree', async () => {
    github.fetchBranches.mockResolvedValue({
      defaultBranch: 'main',
      branches: [{ name: 'main', isDefault: true, headSha: 'h', lastCommitAt: NOW, lastCommitAuthor: 'a', ahead: 0, behind: 0 }],
    });
    github.fetchRepoTree.mockResolvedValue({ sha: 't1', truncated: false, files: [{ path: 'src/a.js', size: 120 }, { path: 'README.md', size: 40 }] });

    const result = await syncRepository(repo._id, 'token', NOW);
    expect(result.counts.files).toBe(2);
    expect(github.fetchRepoTree.mock.calls[0][3]).toBe('main');
    expect(await RepoTree.findOne({ repoId: repo._id }).lean()).toMatchObject({ ref: 'main', sha: 't1', files: [{ path: 'src/a.js', size: 120 }, { path: 'README.md', size: 40 }] });
  });
});

describe('githubService.fetchIssues', () => {
  it('excludes pull requests returned by the issues API', async () => {
    const fakeClient = {
      rest: { issues: { listForRepo: () => {} } },
      paginate: async () => [
        { number: 1, title: 'Real issue', user: { login: 'a' }, state: 'open', created_at: '2026-06-01T00:00:00Z', updated_at: '2026-06-01T00:00:00Z', closed_at: null, labels: [{ name: 'bug' }] },
        { number: 2, title: 'A PR', user: { login: 'b' }, state: 'open', created_at: '2026-06-01T00:00:00Z', updated_at: '2026-06-01T00:00:00Z', closed_at: null, labels: [], pull_request: { url: 'x' } },
      ],
    };
    const issues = await realGithub.fetchIssues(fakeClient, 'acme', 'web', NOW);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ number: 1, authorLogin: 'a', labels: ['bug'] });
    expect(issues[0].createdAt).toBeInstanceOf(Date);
  });
});

describe('POST /api/repos/:owner/:repo/sync', () => {
  const cookie = () => `cp_session=${signSession(user.id)}`;

  it('registers the repo and syncs it', async () => {
    github.getRepository.mockResolvedValue({ githubRepoId: 123, fullName: 'acme/api', owner: 'acme', name: 'api', isPrivate: true });
    const res = await request(createApp()).post('/api/repos/acme/api/sync').set('Cookie', cookie()).expect(200);

    expect(res.body.repo).toMatchObject({ fullName: 'acme/api', syncStatus: 'completed' });
    expect(res.body.counts.commits).toBe(2);
    expect(await Repo.countDocuments({ userId: user._id, githubRepoId: 123 })).toBe(1);
  });

  it('validates owner/repo names', async () => {
    const res = await request(createApp()).post('/api/repos/acme/bad%20name/sync').set('Cookie', cookie()).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 409 while a sync is already running', async () => {
    github.getRepository.mockResolvedValue({ githubRepoId: 99, fullName: 'acme/web', owner: 'acme', name: 'web', isPrivate: false });
    await Repo.updateOne({ _id: repo._id }, { syncStatus: 'syncing', syncStartedAt: new Date() });
    const res = await request(createApp()).post('/api/repos/acme/web/sync').set('Cookie', cookie()).expect(409);
    expect(res.body.error.message).toMatch(/already running/);
  });
});
