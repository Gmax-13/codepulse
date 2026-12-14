import mongoose from 'mongoose';
import { Commit } from '../models/Commit.js';
import { PullRequest } from '../models/PullRequest.js';
import { Issue } from '../models/Issue.js';
import { Review } from '../models/Review.js';
import { HOUR_MS, listDayKeys, listWeekKeys, rangeStart } from '../utils/dateRange.js';

/*
 * Analytics are computed purely from MongoDB (no GitHub calls) with aggregation pipelines.
 *
 * Metric definitions (see README):
 *  - PR cycle time       = mergedAt − createdAt, merged PRs only, bucketed by merge date
 *  - Review turnaround   = firstReviewAt − createdAt, reviewed PRs only, bucketed by first-review date
 *  - Issue resolution    = closedAt − createdAt, closed issues only, bucketed by close date
 *  - PR size             = additions + deletions; Small 1–50, Medium 51–200, Large 201+
 *  - PR flow phases (merged PRs; the three phases add up to the cycle time):
 *      waiting for review = createdAt → first review (or → merge if never reviewed)
 *      in review          = first review → first approval (or → merge if never approved)
 *      waiting to merge   = first approval → merge
 *  - Daily/weekly buckets use the requested IANA time zone; weeks start on Monday.
 */

export { buildContext, weekOf, hoursBetween, round1 };

export const SIZE_BUCKETS = [
  { key: 'small', label: 'Small', range: '1–50 lines', min: 1 },
  { key: 'medium', label: 'Medium', range: '51–200 lines', min: 51 },
  { key: 'large', label: 'Large', range: '201+ lines', min: 201 },
];
export const PR_STATUSES = ['merged', 'open', 'closed'];
const CONTRIBUTOR_LIMIT = 8;
const SCATTER_LIMIT = 500;

// ---------- Shared helpers ----------

function buildContext({ repoId, range, tz = 'UTC', now = new Date() }) {
  const from = rangeStart(range, now);
  return {
    repoId: new mongoose.Types.ObjectId(String(repoId)),
    from,
    now,
    tz,
    window: { $gte: from, $lte: now },
  };
}

const round1 = (value) => (value == null ? null : Math.round(value * 10) / 10);

const hoursBetween = (end, start) => ({ $divide: [{ $subtract: [end, start] }, HOUR_MS] });

/** 'YYYY-MM-DD' of the Monday starting the week that contains `dateExpr`, in time zone `tz`. */
const weekOf = (dateExpr, tz) => ({
  $dateToString: {
    format: '%Y-%m-%d',
    date: { $dateTrunc: { date: dateExpr, unit: 'week', timezone: tz, startOfWeek: 'monday' } },
    timezone: tz,
  },
});

/** Accumulators for average and p90 of a `hours` field. $percentile requires MongoDB 7.0+. */
const durationAccumulators = {
  count: { $sum: 1 },
  avgHours: { $avg: '$hours' },
  p90Hours: { $percentile: { input: '$hours', p: [0.9], method: 'approximate' } },
};

const formatDuration = (group) => ({
  count: group?.count ?? 0,
  avgHours: round1(group?.avgHours ?? null),
  p90Hours: round1(group?.p90Hours?.[0] ?? null),
});

/**
 * Average / p90 duration between two date fields, overall and per week.
 * Only documents whose end date falls inside the window are included, which
 * automatically excludes documents with no end date (e.g. unmerged PRs).
 */
async function durationMetric(Model, ctx, startField, endField) {
  const [result] = await Model.aggregate([
    { $match: { repoId: ctx.repoId, [endField]: ctx.window } },
    {
      $project: {
        hours: hoursBetween(`$${endField}`, `$${startField}`),
        week: weekOf(`$${endField}`, ctx.tz),
      },
    },
    {
      $facet: {
        overall: [{ $group: { _id: null, ...durationAccumulators } }],
        weekly: [{ $group: { _id: '$week', ...durationAccumulators } }],
      },
    },
  ]);

  const weekly = new Map(result.weekly.map((w) => [w._id, w]));
  return {
    summary: formatDuration(result.overall[0]),
    trend: listWeekKeys(ctx.from, ctx.now, ctx.tz).map((week) => ({ week, ...formatDuration(weekly.get(week)) })),
  };
}

const countsByKey = (rows) => new Map(rows.map((r) => [r._id, r.count]));

// ---------- Metrics ----------

export async function commitsOverTime(params) {
  const ctx = buildContext(params);
  const rows = await Commit.aggregate([
    { $match: { repoId: ctx.repoId, date: ctx.window } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: ctx.tz } },
        count: { $sum: 1 },
      },
    },
  ]);
  const byDay = countsByKey(rows);
  const data = listDayKeys(ctx.from, ctx.now, ctx.tz).map((date) => ({ date, commits: byDay.get(date) ?? 0 }));
  return { data, total: data.reduce((sum, d) => sum + d.commits, 0) };
}

export async function commitHeatmap(params) {
  const ctx = buildContext(params);
  const rows = await Commit.aggregate([
    { $match: { repoId: ctx.repoId, date: ctx.window } },
    {
      $group: {
        _id: {
          dow: { $dayOfWeek: { date: '$date', timezone: ctx.tz } }, // 1 = Sunday … 7 = Saturday
          hour: { $hour: { date: '$date', timezone: ctx.tz } },
        },
        count: { $sum: 1 },
      },
    },
  ]);

  // Output uses day 0 = Monday … 6 = Sunday.
  const cells = new Map(rows.map((r) => [`${(r._id.dow + 5) % 7}-${r._id.hour}`, r.count]));
  const data = [];
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      data.push({ day, hour, count: cells.get(`${day}-${hour}`) ?? 0 });
    }
  }
  return { data, max: Math.max(0, ...data.map((d) => d.count)) };
}

export async function prCycleTime(params) {
  return durationMetric(PullRequest, buildContext(params), 'createdAt', 'mergedAt');
}

export async function reviewTurnaround(params) {
  return durationMetric(PullRequest, buildContext(params), 'createdAt', 'firstReviewAt');
}

export async function prSizeDistribution(params) {
  const ctx = buildContext(params);
  const rows = await PullRequest.aggregate([
    { $match: { repoId: ctx.repoId, createdAt: ctx.window, size: { $gte: 1 } } },
    {
      $bucket: {
        groupBy: '$size',
        boundaries: [...SIZE_BUCKETS.map((b) => b.min), Number.MAX_SAFE_INTEGER],
        output: { count: { $sum: 1 } },
      },
    },
  ]);
  const byMin = countsByKey(rows);
  const data = SIZE_BUCKETS.map(({ key, label, range, min }) => ({ key, label, range, count: byMin.get(min) ?? 0 }));
  return { data, total: data.reduce((sum, d) => sum + d.count, 0) };
}

export async function prStatus(params) {
  const ctx = buildContext(params);
  const rows = await PullRequest.aggregate([
    { $match: { repoId: ctx.repoId, createdAt: ctx.window } },
    { $group: { _id: '$state', count: { $sum: 1 } } },
  ]);
  const byState = countsByKey(rows);
  const data = PR_STATUSES.map((status) => ({ status, count: byState.get(status) ?? 0 }));
  return { data, total: data.reduce((sum, d) => sum + d.count, 0) };
}

export async function issueResolution(params) {
  const ctx = buildContext(params);
  const [duration, [flow]] = await Promise.all([
    durationMetric(Issue, ctx, 'createdAt', 'closedAt'),
    Issue.aggregate([
      { $match: { repoId: ctx.repoId, $or: [{ createdAt: ctx.window }, { closedAt: ctx.window }] } },
      {
        $facet: {
          opened: [
            { $match: { createdAt: ctx.window } },
            { $group: { _id: weekOf('$createdAt', ctx.tz), count: { $sum: 1 } } },
          ],
          closed: [
            { $match: { closedAt: ctx.window } },
            { $group: { _id: weekOf('$closedAt', ctx.tz), count: { $sum: 1 } } },
          ],
        },
      },
    ]),
  ]);

  const opened = countsByKey(flow.opened);
  const closed = countsByKey(flow.closed);
  return {
    summary: duration.summary,
    trend: listWeekKeys(ctx.from, ctx.now, ctx.tz).map((week) => ({
      week,
      opened: opened.get(week) ?? 0,
      closed: closed.get(week) ?? 0,
    })),
  };
}

export async function contributors(params) {
  const ctx = buildContext(params);
  const rows = await Commit.aggregate([
    { $match: { repoId: ctx.repoId, date: ctx.window } },
    {
      $project: {
        _id: 0,
        login: { $ifNull: ['$authorLogin', '$authorName'] },
        commits: { $literal: 1 },
        prs: { $literal: 0 },
      },
    },
    {
      $unionWith: {
        coll: PullRequest.collection.name,
        pipeline: [
          { $match: { repoId: ctx.repoId, createdAt: ctx.window } },
          { $project: { _id: 0, login: '$authorLogin', commits: { $literal: 0 }, prs: { $literal: 1 } } },
        ],
      },
    },
    { $match: { login: { $ne: null } } },
    { $group: { _id: '$login', commits: { $sum: '$commits' }, prs: { $sum: '$prs' } } },
    { $addFields: { total: { $add: ['$commits', '$prs'] } } },
    { $sort: { total: -1, _id: 1 } },
    { $limit: CONTRIBUTOR_LIMIT },
  ]);
  return { data: rows.map((r) => ({ login: r._id, commits: r.commits, prs: r.prs, total: r.total })) };
}

export async function summary(params) {
  const ctx = buildContext(params);
  const [commitWeeks, mergedWeeks, issueWeeks, openIssues] = await Promise.all([
    Commit.aggregate([
      { $match: { repoId: ctx.repoId, date: ctx.window } },
      { $group: { _id: weekOf('$date', ctx.tz), count: { $sum: 1 } } },
    ]),
    PullRequest.aggregate([
      { $match: { repoId: ctx.repoId, mergedAt: ctx.window } },
      {
        $group: {
          _id: weekOf('$mergedAt', ctx.tz),
          count: { $sum: 1 },
          totalHours: { $sum: hoursBetween('$mergedAt', '$createdAt') },
        },
      },
    ]),
    Issue.aggregate([
      { $match: { repoId: ctx.repoId, createdAt: ctx.window } },
      { $group: { _id: weekOf('$createdAt', ctx.tz), count: { $sum: 1 } } },
    ]),
    Issue.countDocuments({ repoId: ctx.repoId, state: 'open' }), // current snapshot, not range-bound
  ]);

  const commits = countsByKey(commitWeeks);
  const merged = new Map(mergedWeeks.map((w) => [w._id, w]));
  const issuesOpened = countsByKey(issueWeeks);

  const series = listWeekKeys(ctx.from, ctx.now, ctx.tz).map((week) => {
    const m = merged.get(week);
    return {
      week,
      commits: commits.get(week) ?? 0,
      prsMerged: m?.count ?? 0,
      avgCycleTimeHours: m ? round1(m.totalHours / m.count) : null,
      issuesOpened: issuesOpened.get(week) ?? 0,
    };
  });

  const mergedCount = mergedWeeks.reduce((sum, w) => sum + w.count, 0);
  const mergedHours = mergedWeeks.reduce((sum, w) => sum + w.totalHours, 0);

  return {
    totals: {
      commits: commitWeeks.reduce((sum, w) => sum + w.count, 0),
      prsMerged: mergedCount,
      avgCycleTimeHours: mergedCount ? round1(mergedHours / mergedCount) : null,
      openIssues,
    },
    series,
  };
}

// ---------- Pull request flow ----------

export async function prFlow(params) {
  const ctx = buildContext(params);
  const phaseAccumulators = {
    count: { $sum: 1 },
    waitingForReview: { $avg: '$waitingForReview' },
    inReview: { $avg: '$inReview' },
    waitingToMerge: { $avg: '$waitingToMerge' },
    unreviewed: { $sum: '$unreviewed' },
  };

  const [result] = await PullRequest.aggregate([
    { $match: { repoId: ctx.repoId, mergedAt: ctx.window } },
    // First approval, from the stored reviews (a PR author cannot approve their own PR).
    {
      $lookup: {
        from: Review.collection.name,
        localField: 'number',
        foreignField: 'prNumber',
        pipeline: [
          { $match: { repoId: ctx.repoId, state: 'APPROVED' } },
          { $group: { _id: null, at: { $min: '$submittedAt' } } },
        ],
        as: 'approval',
      },
    },
    // Ignore review/approval timestamps after the merge (e.g. post-merge comments).
    {
      $addFields: {
        reviewAt: {
          $cond: [{ $and: ['$firstReviewAt', { $lte: ['$firstReviewAt', '$mergedAt'] }] }, '$firstReviewAt', null],
        },
        approvedAt: { $arrayElemAt: ['$approval.at', 0] },
      },
    },
    {
      $addFields: {
        approvedAt: {
          $cond: [
            { $and: ['$reviewAt', '$approvedAt', { $lte: ['$approvedAt', '$mergedAt'] }, { $gte: ['$approvedAt', '$reviewAt'] }] },
            '$approvedAt',
            null,
          ],
        },
      },
    },
    {
      $project: {
        week: weekOf('$mergedAt', ctx.tz),
        unreviewed: { $cond: ['$reviewAt', 0, 1] },
        waitingForReview: hoursBetween({ $ifNull: ['$reviewAt', '$mergedAt'] }, '$createdAt'),
        inReview: { $cond: ['$reviewAt', hoursBetween({ $ifNull: ['$approvedAt', '$mergedAt'] }, '$reviewAt'), 0] },
        waitingToMerge: { $cond: ['$approvedAt', hoursBetween('$mergedAt', '$approvedAt'), 0] },
      },
    },
    {
      $facet: {
        overall: [{ $group: { _id: null, ...phaseAccumulators } }],
        weekly: [{ $group: { _id: '$week', ...phaseAccumulators } }],
      },
    },
  ]);

  const format = (g) => ({
    count: g?.count ?? 0,
    waitingForReview: round1(g?.waitingForReview ?? null),
    inReview: round1(g?.inReview ?? null),
    waitingToMerge: round1(g?.waitingToMerge ?? null),
  });
  const overall = result.overall[0];
  const weekly = new Map(result.weekly.map((w) => [w._id, w]));

  return {
    summary: {
      ...format(overall),
      unreviewedPct: overall ? Math.round((overall.unreviewed / overall.count) * 100) : null,
    },
    trend: listWeekKeys(ctx.from, ctx.now, ctx.tz).map((week) => ({ week, ...format(weekly.get(week)) })),
  };
}

/** One point per merged PR: size vs. hours to merge. */
export async function prSizeVsCycle(params) {
  const ctx = buildContext(params);
  const rows = await PullRequest.aggregate([
    { $match: { repoId: ctx.repoId, mergedAt: ctx.window } },
    { $sort: { mergedAt: -1 } },
    { $limit: SCATTER_LIMIT },
    {
      $project: {
        _id: 0,
        number: 1,
        title: 1,
        size: 1,
        hours: { $round: [hoursBetween('$mergedAt', '$createdAt'), 1] },
      },
    },
  ]);
  return { data: rows };
}
