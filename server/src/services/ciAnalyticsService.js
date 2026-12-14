import { WorkflowRun } from '../models/WorkflowRun.js';
import { WorkflowJob } from '../models/WorkflowJob.js';
import { Workflow } from '../models/Workflow.js';
import { Release } from '../models/Release.js';
import { buildContext, weekOf, round1 } from './analyticsService.js';
import { jobNameMatches } from '../utils/workflowParser.js';
import { DAY_MS, listWeekKeys } from '../utils/dateRange.js';

/*
 * CI & delivery metrics (GitHub Actions + releases).
 *  - Pass rate = success / (success + failure + timed_out + startup_failure).
 *    Cancelled, skipped and neutral runs are neither passes nor failures.
 *  - Run duration = run started → last update, for completed runs.
 *  - Job stats come from each workflow's 30 most recent completed runs in the range.
 */

export const FAILED_CONCLUSIONS = ['failure', 'timed_out', 'startup_failure'];

const outcomeCounters = {
  passed: { $sum: { $cond: [{ $eq: ['$conclusion', 'success'] }, 1, 0] } },
  failed: { $sum: { $cond: [{ $in: ['$conclusion', FAILED_CONCLUSIONS] }, 1, 0] } },
};

const passRate = (passed, failed) => (passed + failed > 0 ? Math.round((passed / (passed + failed)) * 1000) / 10 : null);

export async function ciHealth(params) {
  const ctx = buildContext(params);
  const [result] = await WorkflowRun.aggregate([
    { $match: { repoId: ctx.repoId, status: 'completed', createdAt: ctx.window } },
    {
      $facet: {
        overall: [
          {
            $group: {
              _id: null,
              runs: { $sum: 1 },
              ...outcomeCounters,
              avgDurationSec: { $avg: '$durationSec' },
              p90DurationSec: { $percentile: { input: '$durationSec', p: [0.9], method: 'approximate' } },
            },
          },
        ],
        weekly: [{ $group: { _id: weekOf('$createdAt', ctx.tz), runs: { $sum: 1 }, ...outcomeCounters } }],
        workflows: [
          {
            $group: {
              _id: '$workflowId',
              name: { $last: '$workflowName' },
              runs: { $sum: 1 },
              ...outcomeCounters,
              avgDurationSec: { $avg: '$durationSec' },
            },
          },
          { $sort: { runs: -1 } },
        ],
      },
    },
  ]);

  const overall = result.overall[0];
  const weekly = new Map(result.weekly.map((w) => [w._id, w]));

  return {
    summary: {
      runs: overall?.runs ?? 0,
      passRate: overall ? passRate(overall.passed, overall.failed) : null,
      avgDurationSec: overall?.avgDurationSec != null ? Math.round(overall.avgDurationSec) : null,
      p90DurationSec: overall?.p90DurationSec?.[0] != null ? Math.round(overall.p90DurationSec[0]) : null,
    },
    trend: listWeekKeys(ctx.from, ctx.now, ctx.tz).map((week) => {
      const w = weekly.get(week);
      const passed = w?.passed ?? 0;
      const failed = w?.failed ?? 0;
      return { week, passed, failed, other: (w?.runs ?? 0) - passed - failed, passRate: passRate(passed, failed) };
    }),
    workflows: result.workflows.map((w) => ({
      workflowId: w._id,
      name: w.name,
      runs: w.runs,
      passRate: passRate(w.passed, w.failed),
      avgDurationSec: w.avgDurationSec != null ? Math.round(w.avgDurationSec) : null,
    })),
  };
}

/** Each workflow's job dependency graph (from its YAML), annotated with per-job stats. */
export async function workflowGraphs(params) {
  const ctx = buildContext(params);
  const [workflows, jobStats] = await Promise.all([
    Workflow.find({ repoId: ctx.repoId }).sort({ name: 1 }).lean(),
    WorkflowJob.aggregate([
      { $match: { repoId: ctx.repoId, startedAt: ctx.window, conclusion: { $nin: [null, 'skipped'] } } },
      {
        $group: {
          _id: { workflowId: '$workflowId', name: '$name' },
          runs: { $sum: 1 },
          ...outcomeCounters,
          totalDurationSec: { $sum: { $ifNull: ['$durationSec', 0] } },
        },
      },
    ]),
  ]);

  const statsByWorkflow = new Map();
  for (const s of jobStats) {
    const list = statsByWorkflow.get(s._id.workflowId) ?? [];
    list.push({ name: s._id.name, ...s });
    statsByWorkflow.set(s._id.workflowId, list);
  }

  return {
    workflows: workflows.map((wf) => {
      const reported = statsByWorkflow.get(wf.githubWorkflowId) ?? [];
      return {
        workflowId: wf.githubWorkflowId,
        name: wf.name,
        path: wf.path,
        state: wf.state,
        parseError: wf.parseError,
        jobs: wf.jobs.map((job) => {
          // Matrix jobs report one entry per combination; combine them.
          const matches = reported.filter((r) => jobNameMatches(r.name, job));
          const runs = matches.reduce((n, m) => n + m.runs, 0);
          const passed = matches.reduce((n, m) => n + m.passed, 0);
          const failed = matches.reduce((n, m) => n + m.failed, 0);
          const totalSec = matches.reduce((n, m) => n + m.totalDurationSec, 0);
          return {
            id: job.id,
            name: job.name,
            needs: job.needs,
            stats: runs > 0 ? { runs, passRate: passRate(passed, failed), avgDurationSec: Math.round(totalSec / runs) } : null,
          };
        }),
      };
    }),
  };
}

export async function releases(params) {
  const ctx = buildContext(params);
  const rows = await Release.find({ repoId: ctx.repoId, publishedAt: ctx.window }, { _id: 0, repoId: 0, __v: 0 })
    .sort({ publishedAt: 1 })
    .lean();

  const spanDays = rows.length > 1 ? (rows.at(-1).publishedAt - rows[0].publishedAt) / DAY_MS : null;
  return {
    summary: {
      count: rows.length,
      avgDaysBetween: spanDays != null ? round1(spanDays / (rows.length - 1)) : null,
    },
    data: rows,
  };
}

// ---------- Flaky & slow jobs ----------

const JOB_LIMIT = 10;

/**
 * Per job (workflow + job name):
 *  - flaky = the same commit saw this job both fail and pass (re-runs or repeated runs)
 *  - duration stats and total CI minutes, over completed, non-skipped jobs.
 */
export async function ciJobs(params) {
  const ctx = buildContext(params);
  const [rows, names] = await Promise.all([
    WorkflowJob.aggregate([
      { $match: { repoId: ctx.repoId, startedAt: ctx.window, conclusion: { $nin: [null, 'skipped', 'cancelled', 'neutral'] } } },
      {
        $group: {
          _id: { workflowId: '$workflowId', name: '$name', sha: '$headSha' },
          runs: { $sum: 1 },
          passed: { $sum: { $cond: [{ $eq: ['$conclusion', 'success'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $in: ['$conclusion', FAILED_CONCLUSIONS] }, 1, 0] } },
          totalSec: { $sum: { $ifNull: ['$durationSec', 0] } },
          durations: { $push: '$durationSec' },
          lastAt: { $max: '$startedAt' },
        },
      },
    ]),
    WorkflowRun.aggregate([{ $match: { repoId: ctx.repoId } }, { $group: { _id: '$workflowId', name: { $last: '$workflowName' } } }]),
  ]);
  const workflowName = new Map(names.map((n) => [n._id, n.name]));

  const jobs = new Map();
  for (const r of rows) {
    const key = `${r._id.workflowId}\u0000${r._id.name}`;
    const job = jobs.get(key) ?? {
      workflowId: r._id.workflowId,
      workflowName: workflowName.get(r._id.workflowId) ?? 'Workflow',
      name: r._id.name,
      runs: 0, passed: 0, failed: 0, totalSec: 0, durations: [], commits: 0, flakyCommits: 0, lastFlakyAt: null,
    };
    job.runs += r.runs;
    job.passed += r.passed;
    job.failed += r.failed;
    job.totalSec += r.totalSec;
    job.durations.push(...r.durations.filter((d) => d != null));
    if (r._id.sha) {
      job.commits += 1;
      if (r.passed > 0 && r.failed > 0) {
        job.flakyCommits += 1;
        if (!job.lastFlakyAt || r.lastAt > job.lastFlakyAt) job.lastFlakyAt = r.lastAt;
      }
    }
    jobs.set(key, job);
  }

  const p90 = (values) => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)];
  };
  const list = [...jobs.values()].map(({ durations, ...job }) => ({
    ...job,
    avgSec: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    p90Sec: p90(durations),
    totalMinutes: Math.round(job.totalSec / 60),
    flakeRate: job.commits ? Math.round((job.flakyCommits / job.commits) * 1000) / 10 : 0,
  }));

  const totalMinutes = list.reduce((sum, j) => sum + j.totalMinutes, 0);
  return {
    summary: {
      jobs: list.length,
      flakyJobs: list.filter((j) => j.flakyCommits > 0).length,
      totalMinutes,
    },
    flaky: list
      .filter((j) => j.flakyCommits > 0)
      .sort((a, b) => b.flakyCommits - a.flakyCommits || b.flakeRate - a.flakeRate)
      .slice(0, JOB_LIMIT),
    slowest: [...list].filter((j) => j.avgSec != null).sort((a, b) => b.avgSec - a.avgSec).slice(0, JOB_LIMIT),
    minutes: [...list]
      .sort((a, b) => b.totalMinutes - a.totalMinutes)
      .slice(0, JOB_LIMIT)
      .map((j) => ({ ...j, pct: totalMinutes ? Math.round((j.totalMinutes / totalMinutes) * 100) : 0 })),
  };
}
