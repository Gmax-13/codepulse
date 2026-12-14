import mongoose from 'mongoose';
import { Commit } from '../models/Commit.js';
import { PullRequest } from '../models/PullRequest.js';
import { Review } from '../models/Review.js';
import { Issue } from '../models/Issue.js';
import { WorkflowRun } from '../models/WorkflowRun.js';
import { Release } from '../models/Release.js';
import { IGNORED_FILE_PATTERN } from './codeAnalyticsService.js';
import { FAILED_CONCLUSIONS } from './ciAnalyticsService.js';
import { DAY_MS, HOUR_MS, dayKey, listDayKeys, startOfYearInTz, yearInTz } from '../utils/dateRange.js';

/*
 * "Wrapped": a year-in-code recap for one repository, for the calendar year to date in the
 * viewer's time zone. With `login`, everything is filtered to that GitHub user ("Just me").
 */

const MIN_COMMITS_FOR_PERSONALITY = 10;
const TOP_FILES = 5;
const TOP_LANGUAGES = 3;
const TOP_PEOPLE = 3;

// File extension (or file name) → language, for the "top languages" slide.
const LANGUAGES = {
  js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
  ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript',
  py: 'Python', ipynb: 'Python', java: 'Java', kt: 'Kotlin', kts: 'Kotlin', go: 'Go', rb: 'Ruby', rs: 'Rust',
  php: 'PHP', cs: 'C#', c: 'C', h: 'C/C++', cpp: 'C++', cc: 'C++', cxx: 'C++', hpp: 'C++',
  swift: 'Swift', m: 'Objective-C', scala: 'Scala', dart: 'Dart', ex: 'Elixir', exs: 'Elixir',
  vue: 'Vue', svelte: 'Svelte', html: 'HTML', css: 'CSS', scss: 'CSS', sass: 'CSS', less: 'CSS',
  md: 'Markdown', mdx: 'Markdown', json: 'JSON', yml: 'YAML', yaml: 'YAML', toml: 'TOML',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', ps1: 'PowerShell', sql: 'SQL', r: 'R', lua: 'Lua',
};
const FILE_NAMES = { dockerfile: 'Docker', makefile: 'Makefile' };

export function languageOf(path) {
  const name = path.split('/').pop().toLowerCase();
  if (FILE_NAMES[name]) return FILE_NAMES[name];
  const dot = name.lastIndexOf('.');
  return dot > 0 ? (LANGUAGES[name.slice(dot + 1)] ?? null) : null;
}

/** Longest run of consecutive calendar days in a list of 'YYYY-MM-DD' keys. */
export function longestStreak(dayKeys) {
  const days = [...new Set(dayKeys)].sort();
  let best = null;
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    const consecutive =
      i < days.length && new Date(`${days[i]}T00:00:00Z`) - new Date(`${days[i - 1]}T00:00:00Z`) === DAY_MS;
    if (!consecutive) {
      const length = i - start;
      if (!best || length > best.days) best = { days: length, start: days[start], end: days[i - 1] };
      start = i;
    }
  }
  return best;
}

/**
 * Coding personality from when commits happen (hours/weekdays in the viewer's time zone).
 * Checked in order; the first rule that matches wins.
 */
export function personalityOf(hourCounts, weekdayCounts) {
  const total = hourCounts.reduce((a, b) => a + b, 0);
  if (total < MIN_COMMITS_FOR_PERSONALITY) return null;
  const share = (hours) => hours.reduce((sum, h) => sum + hourCounts[h], 0) / total;

  const weekendShare = (weekdayCounts[5] + weekdayCounts[6]) / total; // Sat + Sun (index 0 = Monday)
  const nightShare = share([22, 23, 0, 1, 2, 3, 4]);
  const earlyShare = share([5, 6, 7, 8]);
  const officeShare = share([9, 10, 11, 12, 13, 14, 15, 16, 17]);
  const peakHour = hourCounts.indexOf(Math.max(...hourCounts));

  let type = 'steady';
  if (weekendShare >= 0.3) type = 'weekend-warrior';
  else if (nightShare >= 0.3) type = 'night-owl';
  else if (earlyShare >= 0.25) type = 'early-bird';
  else if (officeShare >= 0.7) type = 'nine-to-five';

  const pct = (x) => Math.round(x * 100);
  return { type, peakHour, weekendPct: pct(weekendShare), nightPct: pct(nightShare), earlyPct: pct(earlyShare), officePct: pct(officeShare) };
}

const isWeekday = (key) => {
  const day = new Date(`${key}T00:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
};
const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const hours = (end, start) => (new Date(end) - new Date(start)) / HOUR_MS;

async function commitStats(repoId, window, tz, login) {
  const [result] = await Commit.aggregate([
    { $match: { repoId, date: window, ...(login && { authorLogin: login }) } },
    {
      $facet: {
        totals: [{ $group: { _id: null, commits: { $sum: 1 }, additions: { $sum: '$additions' }, deletions: { $sum: '$deletions' } } }],
        byDay: [{ $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: tz } }, count: { $sum: 1 } } }],
        byHour: [{ $group: { _id: { $hour: { date: '$date', timezone: tz } }, count: { $sum: 1 } } }],
        byWeekday: [{ $group: { _id: { $dayOfWeek: { date: '$date', timezone: tz } }, count: { $sum: 1 } } }],
        files: [
          { $unwind: '$files' },
          { $match: { 'files.path': { $not: IGNORED_FILE_PATTERN } } },
          { $group: { _id: '$files.path', commits: { $sum: 1 } } },
        ],
        authors: [
          { $group: { _id: { $ifNull: ['$authorLogin', '$authorName'] }, commits: { $sum: 1 } } },
          { $match: { _id: { $ne: null } } },
        ],
      },
    },
  ]);
  return result;
}

async function pullRequestStats(repoId, window, login) {
  const author = login ? { authorLogin: login } : {};
  const [opened, merged] = await Promise.all([
    PullRequest.countDocuments({ repoId, createdAt: window, ...author }),
    PullRequest.find({ repoId, mergedAt: window, ...author }, { number: 1, title: 1, size: 1, createdAt: 1, mergedAt: 1, authorLogin: 1 }).lean(),
  ]);
  const withHours = merged.map((pr) => ({ ...pr, hours: hours(pr.mergedAt, pr.createdAt) }));
  const fastest = withHours.reduce((best, pr) => (!best || pr.hours < best.hours ? pr : best), null);
  const biggest = withHours.reduce((best, pr) => (!best || pr.size > best.size ? pr : best), null);
  return {
    opened,
    merged: merged.length,
    avgCycleHours: merged.length ? round1(withHours.reduce((s, pr) => s + pr.hours, 0) / merged.length) : null,
    fastest: fastest && { number: fastest.number, title: fastest.title, hours: round1(fastest.hours) },
    biggest: biggest && biggest.size > 0 ? { number: biggest.number, title: biggest.title, size: biggest.size } : null,
    mergedList: merged, // used for collaborator counts
  };
}

/** Reviews in the window, excluding PR authors replying on their own PRs. */
async function reviewRows(repoId, window) {
  return Review.aggregate([
    { $match: { repoId, submittedAt: window } },
    {
      $lookup: {
        from: PullRequest.collection.name,
        localField: 'prNumber',
        foreignField: 'number',
        pipeline: [{ $match: { repoId } }, { $project: { _id: 0, authorLogin: 1 } }],
        as: 'pr',
      },
    },
    { $project: { reviewerLogin: 1, prAuthor: { $arrayElemAt: ['$pr.authorLogin', 0] } } },
    { $match: { $expr: { $ne: ['$reviewerLogin', '$prAuthor'] } } },
  ]);
}

const topCounts = (keys, limit) => {
  const counts = new Map();
  for (const key of keys) if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([login, count]) => ({ login, count }));
};

export async function wrapped({ repoId: rawRepoId, tz = 'UTC', login = null, now = new Date() }) {
  const repoId = new mongoose.Types.ObjectId(String(rawRepoId));
  const year = yearInTz(now, tz);
  const from = startOfYearInTz(year, tz);
  const window = { $gte: from, $lte: now };
  const me = login || null;

  const [commits, prs, reviews, issuesOpened, issuesClosed, ciRows, releases] = await Promise.all([
    commitStats(repoId, window, tz, me),
    pullRequestStats(repoId, window, me),
    reviewRows(repoId, window),
    Issue.countDocuments({ repoId, createdAt: window, ...(me && { authorLogin: me }) }),
    Issue.countDocuments({ repoId, closedAt: window, ...(me && { authorLogin: me }) }),
    me
      ? Promise.resolve([]) // runs aren't attributed to people, so CI is repo-only
      : WorkflowRun.aggregate([
          { $match: { repoId, status: 'completed', createdAt: window } },
          {
            $group: {
              _id: null,
              runs: { $sum: 1 },
              passed: { $sum: { $cond: [{ $eq: ['$conclusion', 'success'] }, 1, 0] } },
              failed: { $sum: { $cond: [{ $in: ['$conclusion', FAILED_CONCLUSIONS] }, 1, 0] } },
              totalSec: { $sum: { $ifNull: ['$durationSec', 0] } },
            },
          },
        ]),
    me ? Promise.resolve([]) : Release.find({ repoId, publishedAt: window }, { tagName: 1, publishedAt: 1 }).sort({ publishedAt: 1 }).lean(),
  ]);

  // ---- Commits & time ----
  const totals = commits.totals[0] ?? { commits: 0, additions: 0, deletions: 0 };
  const allDays = listDayKeys(from, now, tz);
  const workingDays = allDays.filter(isWeekday).length;
  const byDay = commits.byDay.map((d) => ({ date: d._id, count: d.count }));
  const busiestDay = byDay.reduce((best, d) => (!best || d.count > best.count || (d.count === best.count && d.date < best.date) ? d : best), null);

  const monthCounts = new Map();
  for (const d of byDay) monthCounts.set(d.date.slice(0, 7), (monthCounts.get(d.date.slice(0, 7)) ?? 0) + d.count);
  const currentMonth = Number(dayKey(now, tz).slice(5, 7));
  const months = Array.from({ length: currentMonth }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    return { month, commits: monthCounts.get(month) ?? 0 };
  });
  const busiestMonth = totals.commits ? months.reduce((best, m) => (m.commits > best.commits ? m : best)) : null;

  const hourCounts = Array(24).fill(0);
  for (const h of commits.byHour) hourCounts[h._id] = h.count;
  const weekdayCounts = Array(7).fill(0); // 0 = Monday
  for (const d of commits.byWeekday) weekdayCounts[(d._id + 5) % 7] = d.count;

  // ---- Files & languages ----
  const topFiles = [...commits.files]
    .sort((a, b) => b.commits - a.commits || a._id.localeCompare(b._id))
    .slice(0, TOP_FILES)
    .map((f) => ({ path: f._id, commits: f.commits }));
  const languageCounts = new Map();
  for (const f of commits.files) {
    const language = languageOf(f._id);
    if (language) languageCounts.set(language, (languageCounts.get(language) ?? 0) + f.commits);
  }
  const languageTotal = [...languageCounts.values()].reduce((a, b) => a + b, 0);
  const languages = [...languageCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_LANGUAGES)
    .map(([name, count]) => ({ name, pct: Math.round((count / languageTotal) * 100) }));

  // ---- Reviews & people ----
  const reviewsGiven = me ? reviews.filter((r) => r.reviewerLogin === me) : reviews;
  const reviewsReceived = me ? reviews.filter((r) => r.prAuthor === me) : [];
  let collaborators;
  if (me) {
    // Who you worked with most: the people who reviewed your PRs.
    collaborators = { kind: 'reviewers-of-you', people: topCounts(reviewsReceived.map((r) => r.reviewerLogin), TOP_PEOPLE) };
  } else {
    const activity = new Map(commits.authors.map((a) => [a._id, a.commits]));
    for (const pr of prs.mergedList) if (pr.authorLogin) activity.set(pr.authorLogin, (activity.get(pr.authorLogin) ?? 0) + 1);
    collaborators = {
      kind: 'most-active',
      people: [...activity.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, TOP_PEOPLE)
        .map(([login, count]) => ({ login, count })),
    };
  }

  const ci = ciRows[0];
  return {
    year,
    scope: me ? 'me' : 'repo',
    login: me,
    period: { from, to: now },
    commits: {
      total: totals.commits,
      additions: totals.additions,
      deletions: totals.deletions,
      activeDays: byDay.length,
      perWorkingDay: workingDays ? round1(totals.commits / workingDays) : null,
    },
    busiestDay,
    busiestMonth,
    months,
    streak: longestStreak(byDay.map((d) => d.date)),
    personality: personalityOf(hourCounts, weekdayCounts),
    languages,
    topFiles,
    pullRequests: {
      opened: prs.opened,
      merged: prs.merged,
      avgCycleHours: prs.avgCycleHours,
      fastest: prs.fastest,
      biggest: prs.biggest,
    },
    reviews: {
      given: reviewsGiven.length,
      received: me ? reviewsReceived.length : null,
      topReviewers: me ? [] : topCounts(reviews.map((r) => r.reviewerLogin), TOP_PEOPLE),
    },
    collaborators,
    issues: { opened: issuesOpened, closed: issuesClosed },
    ci: ci && ci.runs > 0
      ? {
          runs: ci.runs,
          passRate: ci.passed + ci.failed > 0 ? Math.round((ci.passed / (ci.passed + ci.failed)) * 1000) / 10 : null,
          totalHours: round1(ci.totalSec / 3600),
        }
      : null,
    releases: releases.length
      ? { count: releases.length, first: releases[0].tagName, latest: releases.at(-1).tagName }
      : null,
  };
}
