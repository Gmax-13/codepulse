import * as github from './githubService.js';
import { Repo } from '../models/Repo.js';
import { Commit } from '../models/Commit.js';
import { PullRequest } from '../models/PullRequest.js';
import { Review } from '../models/Review.js';
import { Issue } from '../models/Issue.js';
import { Workflow } from '../models/Workflow.js';
import { WorkflowRun } from '../models/WorkflowRun.js';
import { WorkflowJob } from '../models/WorkflowJob.js';
import { Release } from '../models/Release.js';
import { Branch } from '../models/Branch.js';
import { CommitGraph } from '../models/CommitGraph.js';
import { RepoTree } from '../models/RepoTree.js';
import { parseWorkflowJobs } from '../utils/workflowParser.js';
import { AppError } from '../utils/AppError.js';
import { mapWithConcurrency } from '../utils/concurrency.js';
import { DAY_MS, HOUR_MS } from '../utils/dateRange.js';

export const SYNC_WINDOW_DAYS = 365;
const STALE_LOCK_MS = 30 * 60 * 1000; // a "syncing" lock older than this is assumed crashed
const COMMIT_BATCH_SIZE = 200; // save commit details in batches so a cut-off sync keeps its progress
const INCREMENTAL_OVERLAP_MS = HOUR_MS; // re-read a little before the last sync to absorb clock skew
const GITHUB_CONCURRENCY = 5;
const JOB_RUNS_PER_WORKFLOW = 30; // job-level stats come from each workflow's 30 most recent completed runs
const RUN_OVERLAP_MS = DAY_MS; // re-read a day of runs so runs in progress at the last sync get their final result
const GRAPH_BRANCHES = 9; // commit graph: default branch + the 9 most recently active branches
const GRAPH_DEPTH_DEFAULT = 40;
const GRAPH_DEPTH_BRANCH = 15;
const JOBS_VERSION = 2; // 2 = jobs fetched for every attempt (bumping this re-fetches older runs' jobs once)

/** Upserts many documents in one round-trip, keyed by `keyFields`. Never deletes. */
export async function bulkUpsert(Model, docs, keyFields) {
  if (docs.length === 0) return 0;
  const ops = docs.map((doc) => ({
    updateOne: {
      filter: Object.fromEntries(keyFields.map((k) => [k, doc[k]])),
      update: { $set: doc },
      upsert: true,
    },
  }));
  const result = await Model.bulkWrite(ops, { ordered: false });
  return result.upsertedCount + result.modifiedCount;
}

/**
 * Reviews submitted by someone other than the PR author, oldest first.
 * (An author replying in their own PR's review thread is not a review of their work.)
 */
export function externalReviews(reviews, authorLogin) {
  return reviews
    .filter((r) => r.reviewerLogin !== authorLogin)
    .sort((a, b) => a.submittedAt - b.submittedAt);
}

async function syncCommits(client, repo, windowStart) {
  // Listing commits is cheap (100 per request), so always list the full window — this also catches
  // commits pushed late with old author dates. Fetching line stats and files costs one request per
  // commit, so that part is incremental: only SHAs we have not stored with their files yet.
  const commits = await github.fetchCommitList(client, repo.owner, repo.name, windowStart);
  if (commits.length === 0) return 0;

  const known = await Commit.find(
    { repoId: repo._id, sha: { $in: commits.map((c) => c.sha) }, files: { $exists: true } },
    { sha: 1 }
  ).lean();
  const knownShas = new Set(known.map((c) => c.sha));
  const fresh = commits.filter((c) => !knownShas.has(c.sha));

  // A year of a busy repo can be thousands of requests; saving each batch means a sync that hits
  // the rate limit resumes where it stopped next time (stored commits are skipped above).
  for (let i = 0; i < fresh.length; i += COMMIT_BATCH_SIZE) {
    const batch = fresh.slice(i, i + COMMIT_BATCH_SIZE);
    const docs = await mapWithConcurrency(batch, GITHUB_CONCURRENCY, async (commit) => ({
      ...commit,
      ...(await github.fetchCommitDetails(client, repo.owner, repo.name, commit.sha)),
      repoId: repo._id,
    }));
    await bulkUpsert(Commit, docs, ['repoId', 'sha']);
  }
  return fresh.length;
}

async function syncPullRequests(client, repo, since) {
  // Re-fetching every PR updated since the last sync keeps merged/closed states and reviews current.
  // Open PRs are always re-fetched too, so review requests and draft status stay accurate for the review queue.
  const updated = await github.fetchUpdatedPullNumbers(client, repo.owner, repo.name, since);
  const open = await PullRequest.find({ repoId: repo._id, state: 'open' }, { number: 1 }).lean();
  const numbers = [...new Set([...updated, ...open.map((p) => p.number)])];
  const results = await mapWithConcurrency(numbers, GITHUB_CONCURRENCY, (number) =>
    github.fetchPullWithReviews(client, repo.owner, repo.name, number)
  );

  const prDocs = [];
  const reviewDocs = [];
  for (const { pullRequest, reviews } of results) {
    const external = externalReviews(reviews, pullRequest.authorLogin);
    prDocs.push({
      ...pullRequest,
      repoId: repo._id,
      size: pullRequest.additions + pullRequest.deletions,
      reviewCount: external.length,
      firstReviewAt: external[0]?.submittedAt ?? null,
    });
    reviewDocs.push(...reviews.map((r) => ({ ...r, repoId: repo._id })));
  }

  await bulkUpsert(PullRequest, prDocs, ['repoId', 'number']);
  await bulkUpsert(Review, reviewDocs, ['repoId', 'githubReviewId']);
  return prDocs.length;
}

async function syncIssues(client, repo, since) {
  const issues = await github.fetchIssues(client, repo.owner, repo.name, since);
  const docs = issues.map((issue) => ({ ...issue, repoId: repo._id }));
  await bulkUpsert(Issue, docs, ['repoId', 'number']);
  return docs.length;
}

/** Workflow definitions (job graph from the YAML) — a snapshot; workflows removed on GitHub are dropped. */
async function syncWorkflows(client, repo, now) {
  const definitions = await github.fetchWorkflows(client, repo.owner, repo.name);
  const docs = definitions.map(({ yamlText, ...wf }) => ({
    ...wf,
    ...parseWorkflowJobs(yamlText),
    repoId: repo._id,
    syncedAt: now,
  }));
  await bulkUpsert(Workflow, docs, ['repoId', 'githubWorkflowId']);
  await Workflow.deleteMany({ repoId: repo._id, syncedAt: { $lt: now } }); // only after a successful fetch
  return docs.length;
}

/** Workflow runs since the last sync, then jobs for each workflow's most recent completed runs. */
async function syncWorkflowRuns(client, repo, since, windowStart) {
  const runsSince = new Date(Math.max(windowStart.getTime(), since.getTime() - RUN_OVERLAP_MS));
  const runs = await github.fetchWorkflowRuns(client, repo.owner, repo.name, runsSince);
  await bulkUpsert(WorkflowRun, runs.map((r) => ({ ...r, repoId: repo._id })), ['repoId', 'githubRunId']);

  const recentByWorkflow = await WorkflowRun.aggregate([
    { $match: { repoId: repo._id, status: 'completed', createdAt: { $gte: windowStart } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$workflowId',
        runs: { $push: { id: '$githubRunId', version: '$jobsVersion', attempt: '$runAttempt', fetchedAttempt: '$jobsAttempt' } },
      },
    },
    { $project: { runs: { $slice: ['$runs', JOB_RUNS_PER_WORKFLOW] } } },
  ]);
  // Fetch jobs for runs never fetched with the current method, or re-run since we last looked.
  const pending = recentByWorkflow.flatMap((group) =>
    group.runs
      .filter((r) => (r.version ?? 0) < JOBS_VERSION || r.fetchedAttempt !== (r.attempt ?? 1))
      .map((r) => ({ runId: r.id, workflowId: group._id, attempt: r.attempt ?? 1 }))
  );

  const jobLists = await mapWithConcurrency(pending, GITHUB_CONCURRENCY, async ({ runId, workflowId }) =>
    (await github.fetchRunJobs(client, repo.owner, repo.name, runId)).map((job) => ({ ...job, workflowId, repoId: repo._id }))
  );
  await bulkUpsert(WorkflowJob, jobLists.flat(), ['repoId', 'githubJobId']);
  if (pending.length > 0) {
    await WorkflowRun.bulkWrite(
      pending.map((p) => ({
        updateOne: {
          filter: { repoId: repo._id, githubRunId: p.runId },
          update: { $set: { jobsSynced: true, jobsVersion: JOBS_VERSION, jobsAttempt: p.attempt } },
        },
      })),
      { ordered: false }
    );
  }
  return runs.length;
}

async function syncReleases(client, repo, windowStart) {
  const releases = await github.fetchReleases(client, repo.owner, repo.name, windowStart);
  await bulkUpsert(Release, releases.map((r) => ({ ...r, repoId: repo._id })), ['repoId', 'githubReleaseId']);
  return releases.length;
}

/** Branch snapshot (ahead/behind vs default) plus recent cross-branch history for the commit graph. */
async function syncBranchesAndGraph(client, repo, now) {
  const { defaultBranch, branches } = await github.fetchBranches(client, repo.owner, repo.name);
  await bulkUpsert(Branch, branches.map((b) => ({ ...b, repoId: repo._id, syncedAt: now })), ['repoId', 'name']);
  await Branch.deleteMany({ repoId: repo._id, syncedAt: { $lt: now } }); // branches deleted on GitHub

  const active = branches
    .filter((b) => !b.isDefault)
    .sort((a, b) => (b.lastCommitAt ?? 0) - (a.lastCommitAt ?? 0))
    .slice(0, GRAPH_BRANCHES);
  const specs = defaultBranch
    ? [{ name: defaultBranch, depth: GRAPH_DEPTH_DEFAULT }, ...active.map((b) => ({ name: b.name, depth: GRAPH_DEPTH_BRANCH }))]
    : [];
  const histories = await github.fetchBranchHistories(client, repo.owner, repo.name, specs);

  const byOid = new Map();
  for (const history of histories) for (const commit of history.commits) byOid.set(commit.oid, commit);
  const headSha = new Map(branches.map((b) => [b.name, b.headSha]));

  await CommitGraph.updateOne(
    { repoId: repo._id },
    {
      $set: {
        defaultBranch,
        heads: specs.map((s) => ({ name: s.name, oid: headSha.get(s.name) })),
        commits: [...byOid.values()],
        syncedAt: now,
      },
    },
    { upsert: true }
  );
  return { count: branches.length, defaultBranch };
}

/** File tree of the default branch (paths + sizes) for the project-structure views. */
async function syncRepoTree(client, repo, defaultBranch, now) {
  if (!defaultBranch) return 0;
  const tree = await github.fetchRepoTree(client, repo.owner, repo.name, defaultBranch);
  if (!tree) return 0;
  await RepoTree.updateOne(
    { repoId: repo._id },
    { $set: { ref: defaultBranch, sha: tree.sha, truncated: tree.truncated, files: tree.files, syncedAt: now } },
    { upsert: true }
  );
  return tree.files.length;
}

/**
 * Syncs one repository's last year of activity from GitHub into MongoDB.
 * - Acquires an atomic lock so the same repo cannot sync twice at once.
 * - Incremental: PRs/issues are fetched only if updated since the last successful sync.
 * - On failure, the repo is marked "failed" and previously stored data is left untouched.
 */
export async function syncRepository(repoId, accessToken, now = new Date()) {
  const repo = await Repo.findOneAndUpdate(
    {
      _id: repoId,
      $or: [{ syncStatus: { $ne: 'syncing' } }, { syncStartedAt: { $lt: new Date(now.getTime() - STALE_LOCK_MS) } }],
    },
    { $set: { syncStatus: 'syncing', syncStartedAt: now, lastSyncError: null } },
    { returnDocument: 'after' }
  );
  if (!repo) {
    throw new AppError(409, 'A sync is already running for this repository.', 'SYNC_IN_PROGRESS');
  }

  try {
    const client = github.createClient(accessToken);
    const windowStart = new Date(now.getTime() - SYNC_WINDOW_DAYS * DAY_MS);
    // Incremental only if the last successful sync covered at least the current window.
    const canIncrement =
      repo.lastSyncedAt && repo.lastSyncedAt > windowStart && (repo.syncWindowDays ?? 0) >= SYNC_WINDOW_DAYS;
    const since = canIncrement ? new Date(repo.lastSyncedAt.getTime() - INCREMENTAL_OVERLAP_MS) : windowStart;

    const counts = {
      commits: await syncCommits(client, repo, windowStart),
      pullRequests: await syncPullRequests(client, repo, since),
      issues: await syncIssues(client, repo, since),
      workflows: await syncWorkflows(client, repo, now),
      workflowRuns: await syncWorkflowRuns(client, repo, since, windowStart),
      releases: await syncReleases(client, repo, windowStart),
    };
    const branchResult = await syncBranchesAndGraph(client, repo, now);
    counts.branches = branchResult.count;
    counts.files = await syncRepoTree(client, repo, branchResult.defaultBranch, now);

    await Repo.updateOne(
      { _id: repo._id },
      {
        $set: {
          syncStatus: 'completed',
          lastSyncedAt: now,
          syncWindowDays: SYNC_WINDOW_DAYS,
          syncStartedAt: null,
          lastSyncError: null,
        },
      }
    );
    return { counts, incremental: since > windowStart };
  } catch (err) {
    const message = err instanceof AppError ? err.message : err.message?.slice(0, 300) || 'Sync failed';
    await Repo.updateOne(
      { _id: repo._id },
      { $set: { syncStatus: 'failed', syncStartedAt: null, lastSyncError: message } }
    );
    throw err;
  }
}
