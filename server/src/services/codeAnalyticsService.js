import { Commit } from '../models/Commit.js';
import { Branch } from '../models/Branch.js';
import { CommitGraph } from '../models/CommitGraph.js';
import { buildContext } from './analyticsService.js';
import { DAY_MS } from '../utils/dateRange.js';

/*
 * Code-level views: file hotspots, branch health and the commit graph.
 *  - Hotspot = a file changed by many commits in the range (lockfiles and build output excluded).
 *  - A branch is stale when its last commit is 30+ days old.
 *  - Branches and the commit graph are snapshots from the last sync, so they ignore the date range.
 */

const HOTSPOT_LIMIT = 25;
const STALE_BRANCH_DAYS = 30;

// Generated files that change constantly but say nothing about where engineering effort goes.
export const IGNORED_FILE_PATTERN =
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|composer\.lock|Gemfile\.lock|Cargo\.lock|poetry\.lock|Pipfile\.lock|go\.sum)$|(^|\/)(dist|build|vendor|node_modules)\/|\.min\.(js|css)$/;

export async function hotspots(params) {
  const ctx = buildContext(params);
  const rows = await Commit.aggregate([
    { $match: { repoId: ctx.repoId, date: ctx.window, 'files.0': { $exists: true } } },
    { $unwind: '$files' },
    { $match: { 'files.path': { $not: IGNORED_FILE_PATTERN } } },
    {
      $group: {
        _id: '$files.path',
        commits: { $sum: 1 },
        churn: { $sum: { $add: ['$files.additions', '$files.deletions'] } },
        authors: { $addToSet: { $ifNull: ['$authorLogin', '$authorName'] } },
      },
    },
    { $sort: { commits: -1, churn: -1, _id: 1 } },
    { $limit: HOTSPOT_LIMIT },
  ]);

  const [{ withFiles = 0, total = 0 } = {}] = await Commit.aggregate([
    { $match: { repoId: ctx.repoId, date: ctx.window } },
    { $group: { _id: null, total: { $sum: 1 }, withFiles: { $sum: { $cond: [{ $isArray: '$files' }, 1, 0] } } } },
  ]);

  return {
    data: rows.map((r) => ({
      path: r._id,
      commits: r.commits,
      churn: r.churn,
      authors: r.authors.filter(Boolean).length,
    })),
    // Commits synced before file tracking have no file data until the next sync.
    coverage: { commitsWithFiles: withFiles, commits: total },
  };
}

export async function branches(params) {
  const ctx = buildContext(params);
  const rows = await Branch.find({ repoId: ctx.repoId }, { _id: 0, repoId: 0, __v: 0 }).lean();
  const staleBefore = new Date(ctx.now.getTime() - STALE_BRANCH_DAYS * DAY_MS);

  const data = rows
    .map((b) => ({ ...b, isStale: !b.isDefault && b.lastCommitAt != null && b.lastCommitAt < staleBefore }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || (b.lastCommitAt ?? 0) - (a.lastCommitAt ?? 0));

  return {
    defaultBranch: data.find((b) => b.isDefault)?.name ?? null,
    syncedAt: rows[0]?.syncedAt ?? null,
    summary: { total: data.length, stale: data.filter((b) => b.isStale).length },
    data,
  };
}

export async function commitGraph(params) {
  const ctx = buildContext(params);
  const graph = await CommitGraph.findOne({ repoId: ctx.repoId }).lean();
  if (!graph) return { defaultBranch: null, heads: [], commits: [], syncedAt: null };
  return {
    defaultBranch: graph.defaultBranch,
    heads: graph.heads,
    commits: graph.commits,
    syncedAt: graph.syncedAt,
  };
}

// ---------- Change coupling ("files that change together") ----------

const MAX_FILES_PER_COMMIT = 25; // bigger commits (mass renames, formatting) say little about coupling
const MIN_CO_CHANGES = 3;
const COUPLING_LIMIT = 15;

/**
 * Pairs of files that are often changed in the same commit.
 * confidence = co-changes ÷ changes of the less-changed file of the pair.
 */
export function couplingFromCommits(commitFileLists) {
  const fileChanges = new Map();
  const pairs = new Map();
  for (const files of commitFileLists) {
    const paths = [...new Set(files)].filter((p) => !IGNORED_FILE_PATTERN.test(p)).sort();
    for (const p of paths) fileChanges.set(p, (fileChanges.get(p) ?? 0) + 1);
    if (paths.length < 2 || paths.length > MAX_FILES_PER_COMMIT) continue;
    for (let i = 0; i < paths.length; i++) {
      for (let j = i + 1; j < paths.length; j++) {
        const key = `${paths[i]}\u0000${paths[j]}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  return [...pairs.entries()]
    .filter(([, count]) => count >= MIN_CO_CHANGES)
    .map(([key, count]) => {
      const [a, b] = key.split('\u0000');
      return { a, b, count, confidence: Math.round((count / Math.min(fileChanges.get(a), fileChanges.get(b))) * 100) };
    })
    .sort((x, y) => y.count - x.count || y.confidence - x.confidence || x.a.localeCompare(y.a))
    .slice(0, COUPLING_LIMIT);
}

export async function changeCoupling(params) {
  const ctx = buildContext(params);
  const commits = await Commit.find(
    { repoId: ctx.repoId, date: ctx.window, 'files.0': { $exists: true } }, // single-file commits count toward each file's total
    { 'files.path': 1 }
  ).lean();
  return { data: couplingFromCommits(commits.map((c) => c.files.map((f) => f.path))) };
}
