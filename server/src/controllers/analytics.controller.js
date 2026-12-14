import * as analytics from '../services/analyticsService.js';
import * as ci from '../services/ciAnalyticsService.js';
import * as code from '../services/codeAnalyticsService.js';
import * as wrappedService from '../services/wrappedService.js';
import * as dev from '../services/devService.js';
import * as structureService from '../services/structureService.js';
import { getArchitecture } from '../services/architectureService.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

// Each endpoint is a thin adapter: validated query + owned repo in, service result out.
const handle = (metric) => async (req, res) => {
  const { range, tz } = req.validated.query;
  res.json(await metric({ repoId: req.repo._id, range, tz }));
};

// Overview & pull requests
export const commitsOverTime = handle(analytics.commitsOverTime);
export const commitHeatmap = handle(analytics.commitHeatmap);
export const prCycleTime = handle(analytics.prCycleTime);
export const reviewTurnaround = handle(analytics.reviewTurnaround);
export const prSizeDistribution = handle(analytics.prSizeDistribution);
export const prStatus = handle(analytics.prStatus);
export const prFlow = handle(analytics.prFlow);
export const prSizeVsCycle = handle(analytics.prSizeVsCycle);
export const issueResolution = handle(analytics.issueResolution);
export const contributors = handle(analytics.contributors);
export const summary = handle(analytics.summary);

// CI & delivery
export const ciHealth = handle(ci.ciHealth);
export const workflowGraphs = handle(ci.workflowGraphs);
export const releases = handle(ci.releases);

// Code & branches
export const hotspots = handle(code.hotspots);
export const branches = handle(code.branches);
export const commitGraph = handle(code.commitGraph);

// Wrapped (calendar year to date). scope=me filters to the signed-in user's GitHub login.
export const wrapped = async (req, res) => {
  const { tz, scope } = req.validated.query;
  const login = scope === 'me' ? await currentLogin(req) : null;
  res.json(await wrappedService.wrapped({ repoId: req.repo._id, tz, login }));
};

// Developer views

async function currentLogin(req) {
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  return user.username;
}

export const reviewQueue = async (req, res) => {
  res.json(await dev.reviewQueue({ repoId: req.repo._id, login: await currentLogin(req) }));
};
export const cleanup = async (req, res) => {
  res.json(await dev.cleanup({ repoId: req.repo._id }));
};
export const structure = async (req, res) => {
  const { range, tz, path } = req.validated.query;
  res.json(await structureService.structure({ repoId: req.repo._id, range, tz, path }));
};
export const structureInsights = handle(structureService.structureInsights);
export const ciJobs = handle(ci.ciJobs);
export const changeCoupling = handle(code.changeCoupling);
export const architecture = async (req, res) => {
  res.json(await getArchitecture(req.repo._id));
};
