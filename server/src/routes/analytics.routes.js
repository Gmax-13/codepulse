import { Router } from 'express';
import { z } from 'zod';
import * as analytics from '../controllers/analytics.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireRepoOwner } from '../middleware/requireRepoOwner.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ALLOWED_RANGES, isValidTimeZone } from '../utils/dateRange.js';

// ?repoId=<id>&range=30|60|90|180|365&tz=<IANA zone, default UTC>
const analyticsQuery = z.object({
  repoId: z.string().regex(/^[a-f\d]{24}$/i, 'must be a valid id'),
  range: z
    .enum(ALLOWED_RANGES.map(String), `must be one of ${ALLOWED_RANGES.join(', ')}`)
    .default('30')
    .transform(Number),
  tz: z.string().max(64).refine(isValidTimeZone, 'must be a valid IANA time zone').default('UTC'),
});

const router = Router();
router.use(requireAuth);

const endpoints = {
  '/commits-over-time': analytics.commitsOverTime,
  '/commit-heatmap': analytics.commitHeatmap,
  '/pr-cycle-time': analytics.prCycleTime,
  '/review-turnaround': analytics.reviewTurnaround,
  '/pr-size-distribution': analytics.prSizeDistribution,
  '/pr-status': analytics.prStatus,
  '/pr-flow': analytics.prFlow,
  '/pr-size-vs-cycle': analytics.prSizeVsCycle,
  '/issue-resolution': analytics.issueResolution,
  '/contributors': analytics.contributors,
  '/summary': analytics.summary,
  '/ci-health': analytics.ciHealth,
  '/workflow-graphs': analytics.workflowGraphs,
  '/releases': analytics.releases,
  '/hotspots': analytics.hotspots,
  '/branches': analytics.branches, // snapshot from the last sync (range ignored)
  '/commit-graph': analytics.commitGraph, // snapshot from the last sync (range ignored)
  '/review-queue': analytics.reviewQueue, // for the signed-in user (range ignored)
  '/cleanup': analytics.cleanup, // current state (range ignored)
  '/structure-insights': analytics.structureInsights,
  '/ci-jobs': analytics.ciJobs,
  '/change-coupling': analytics.changeCoupling,
  '/architecture': analytics.architecture, // generated on demand (POST /api/repos/:repoId/architecture)
};

for (const [path, handler] of Object.entries(endpoints)) {
  router.get(path, validate({ query: analyticsQuery }), requireRepoOwner, asyncHandler(handler));
}

// Wrapped always covers the calendar year to date, so it takes a scope instead of a range.
const wrappedQuery = analyticsQuery.omit({ range: true }).extend({
  scope: z.enum(['repo', 'me'], 'must be repo or me').default('repo'),
});
router.get('/wrapped', validate({ query: wrappedQuery }), requireRepoOwner, asyncHandler(analytics.wrapped));

// Folder explorer: one level of the tree at a time.
const structureQuery = analyticsQuery.extend({
  path: z.string().max(500).default(''),
});
router.get('/structure', validate({ query: structureQuery }), requireRepoOwner, asyncHandler(analytics.structure));

export default router;
