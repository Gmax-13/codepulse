import { RepoTree } from '../models/RepoTree.js';
import { Commit } from '../models/Commit.js';
import { buildContext } from './analyticsService.js';
import { languageOf } from './wrappedService.js';
import { IGNORED_FILE_PATTERN } from './codeAnalyticsService.js';

/*
 * Project structure & ownership, from the default branch's file tree plus who changed what
 * in the selected range.
 *  - "changes" = number of commits touching a file (summed over files for folders).
 *  - Owner share = a person's share of a folder's changes.
 *  - Single-owner risk ("bus factor 1") = a folder with ≥ 10 changes where one person made ≥ 80%.
 */

const MIN_CHANGES_FOR_RISK = 10;
const RISK_SHARE = 0.8;
const CODEOWNER_MIN_SHARE = 0.2;
const MAX_CHILDREN = 300;

export const TEST_FILE = /(^|\/)(__tests__|tests?|spec|e2e)\/|\.(test|spec)\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$|_test\.(go|py)$/i;
const CODE_LANGUAGES = new Set([
  'JavaScript', 'TypeScript', 'Python', 'Java', 'Kotlin', 'Go', 'Ruby', 'Rust', 'PHP', 'C#', 'C', 'C/C++', 'C++',
  'Swift', 'Objective-C', 'Scala', 'Dart', 'Elixir', 'Vue', 'Svelte', 'Lua', 'R',
]);
const GITHUB_LOGIN = /^[A-Za-z0-9-]+$/;

/** Per-file activity in the range: changes, churn and changes per author. */
async function fileActivity(ctx) {
  const rows = await Commit.aggregate([
    { $match: { repoId: ctx.repoId, date: ctx.window, 'files.0': { $exists: true } } },
    { $project: { author: { $ifNull: ['$authorLogin', '$authorName'] }, files: 1 } },
    { $unwind: '$files' },
    {
      $group: {
        _id: { path: '$files.path', author: '$author' },
        changes: { $sum: 1 },
        churn: { $sum: { $add: ['$files.additions', '$files.deletions'] } },
      },
    },
  ]);
  const byPath = new Map();
  for (const r of rows) {
    const entry = byPath.get(r._id.path) ?? { changes: 0, churn: 0, authors: new Map() };
    entry.changes += r.changes;
    entry.churn += r.churn;
    if (r._id.author) entry.authors.set(r._id.author, (entry.authors.get(r._id.author) ?? 0) + r.changes);
    byPath.set(r._id.path, entry);
  }
  return byPath;
}

function newBucket() {
  return { files: 0, bytes: 0, changes: 0, churn: 0, authors: new Map(), languages: new Map(), coldFiles: 0, testFiles: 0, sourceFiles: 0 };
}

function addFile(bucket, file, activity) {
  bucket.files += 1;
  bucket.bytes += file.size;
  const language = languageOf(file.path);
  if (language) bucket.languages.set(language, (bucket.languages.get(language) ?? 0) + file.size);
  if (TEST_FILE.test(file.path)) bucket.testFiles += 1;
  else if (CODE_LANGUAGES.has(language)) bucket.sourceFiles += 1;
  if (!activity) {
    bucket.coldFiles += 1;
    return;
  }
  bucket.changes += activity.changes;
  bucket.churn += activity.churn;
  for (const [author, n] of activity.authors) bucket.authors.set(author, (bucket.authors.get(author) ?? 0) + n);
}

/** Owners of a bucket, largest share first. */
function owners(bucket, limit = 3) {
  return [...bucket.authors.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([login, changes]) => ({ login, changes, pct: Math.round((changes / bucket.changes) * 100) }));
}

const isRisk = (bucket) => {
  if (bucket.changes < MIN_CHANGES_FOR_RISK) return false;
  const top = Math.max(...bucket.authors.values());
  return top / bucket.changes >= RISK_SHARE;
};

function languageShares(bucket, limit) {
  const total = [...bucket.languages.values()].reduce((a, b) => a + b, 0);
  return [...bucket.languages.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, bytes]) => ({ name, bytes, pct: total ? Math.round((bytes / total) * 100) : 0 }));
}

async function loadTree(ctx) {
  const tree = await RepoTree.findOne({ repoId: ctx.repoId }).lean();
  if (!tree) return null;
  // Generated/vendored files would drown out the real structure.
  return { ...tree, files: tree.files.filter((f) => !IGNORED_FILE_PATTERN.test(f.path)) };
}

const unavailable = { available: false };

/** One level of the folder explorer: the folder's summary and its direct children. */
export async function structure({ path = '', ...params }) {
  const ctx = buildContext(params);
  const [tree, activity] = await Promise.all([loadTree(ctx), fileActivity(ctx)]);
  if (!tree) return unavailable;

  const folder = path.replace(/^\/+|\/+$/g, '');
  const prefix = folder ? `${folder}/` : '';
  const summary = newBucket();
  const children = new Map();

  for (const file of tree.files) {
    if (!file.path.startsWith(prefix)) continue;
    const rest = file.path.slice(prefix.length);
    const [name, ...deeper] = rest.split('/');
    const type = deeper.length ? 'dir' : 'file';
    const key = `${type}:${name}`;
    if (!children.has(key)) children.set(key, { name, type, path: prefix + name, bucket: newBucket() });
    const act = activity.get(file.path);
    addFile(children.get(key).bucket, file, act);
    addFile(summary, file, act);
  }
  if (folder && summary.files === 0) return { available: true, notFound: true, path: folder };

  const list = [...children.values()]
    .sort((a, b) => b.bucket.bytes - a.bucket.bytes || a.name.localeCompare(b.name))
    .slice(0, MAX_CHILDREN)
    .map(({ name, type, path: childPath, bucket }) => ({
      name,
      type,
      path: childPath,
      files: bucket.files,
      bytes: bucket.bytes,
      changes: bucket.changes,
      churn: bucket.churn,
      topOwner: bucket.changes ? owners(bucket, 1)[0] : null,
      ownerCount: bucket.authors.size,
      risk: isRisk(bucket),
    }));

  return {
    available: true,
    ref: tree.ref,
    syncedAt: tree.syncedAt,
    truncated: tree.truncated,
    path: folder,
    breadcrumbs: folder ? folder.split('/').map((name, i, all) => ({ name, path: all.slice(0, i + 1).join('/') })) : [],
    summary: {
      files: summary.files,
      bytes: summary.bytes,
      changes: summary.changes,
      coldFiles: summary.coldFiles,
      testFiles: summary.testFiles,
      sourceFiles: summary.sourceFiles,
      owners: summary.changes ? owners(summary, 5) : [],
      risk: isRisk(summary),
      languages: languageShares(summary, 5),
    },
    children: list,
    childrenTruncated: children.size > MAX_CHILDREN,
  };
}

/** Folder buckets for every folder up to `maxDepth` levels deep. */
function folderBuckets(files, activity, maxDepth) {
  const buckets = new Map();
  for (const file of files) {
    const parts = file.path.split('/').slice(0, -1);
    for (let depth = 1; depth <= Math.min(maxDepth, parts.length); depth++) {
      const key = parts.slice(0, depth).join('/');
      if (!buckets.has(key)) buckets.set(key, newBucket());
      addFile(buckets.get(key), file, activity.get(file.path));
    }
  }
  return buckets;
}

/** Draft CODEOWNERS from who changed each top-level folder most (GitHub logins only). */
export function buildCodeowners(topLevel, overall, rangeDays) {
  const handles = (bucket) =>
    owners(bucket, 3)
      .filter((o) => GITHUB_LOGIN.test(o.login) && o.pct >= CODEOWNER_MIN_SHARE * 100)
      .map((o) => `@${o.login}`);
  const lines = [
    `# Draft generated by CodePulse from the last ${rangeDays} days of commits.`,
    '# Review before committing: owners should be people (or teams) who can approve changes.',
  ];
  const fallback = overall.changes ? handles(overall) : [];
  if (fallback.length) lines.push(`* ${fallback.join(' ')}`);
  for (const [folder, bucket] of [...topLevel.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (bucket.changes < 3) continue;
    const h = handles(bucket);
    if (h.length) lines.push(`/${folder}/ ${h.join(' ')}`);
  }
  return lines.join('\n');
}

/** Whole-repo structure insights: languages, largest/cold files, tests, ownership risk, CODEOWNERS. */
export async function structureInsights(params) {
  const ctx = buildContext(params);
  const [tree, activity] = await Promise.all([loadTree(ctx), fileActivity(ctx)]);
  if (!tree) return unavailable;

  const overall = newBucket();
  for (const file of tree.files) addFile(overall, file, activity.get(file.path));

  const buckets = folderBuckets(tree.files, activity, 2);
  const topLevel = new Map([...buckets].filter(([key]) => !key.includes('/')));
  const folderRow = ([path, b]) => ({
    path,
    files: b.files,
    changes: b.changes,
    owner: b.changes ? owners(b, 1)[0] : null,
  });

  return {
    available: true,
    ref: tree.ref,
    syncedAt: tree.syncedAt,
    truncated: tree.truncated,
    totals: {
      files: overall.files,
      bytes: overall.bytes,
      folders: buckets.size,
      coldFiles: overall.coldFiles,
      coldPct: overall.files ? Math.round((overall.coldFiles / overall.files) * 100) : 0,
      testFiles: overall.testFiles,
      sourceFiles: overall.sourceFiles,
    },
    languages: languageShares(overall, 8),
    largestFiles: [...tree.files]
      .sort((a, b) => b.size - a.size)
      .slice(0, 10)
      .map((f) => ({ path: f.path, bytes: f.size })),
    hotFolders: [...buckets].filter(([, b]) => b.changes > 0).sort((a, b) => b[1].changes - a[1].changes).slice(0, 8).map(folderRow),
    singleOwnerRisks: [...buckets].filter(([, b]) => isRisk(b)).sort((a, b) => b[1].changes - a[1].changes).slice(0, 10).map(folderRow),
    tests: [...topLevel]
      .filter(([, b]) => b.sourceFiles + b.testFiles > 0)
      .map(([folder, b]) => ({
        folder,
        sourceFiles: b.sourceFiles,
        testFiles: b.testFiles,
        ratio: b.sourceFiles ? Math.round((b.testFiles / b.sourceFiles) * 100) / 100 : null,
      }))
      .sort((a, b) => b.sourceFiles - a.sourceFiles),
    codeowners: buildCodeowners(topLevel, overall, params.range),
  };
}
