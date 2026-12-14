import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

export function notFound(req, res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}

// Translate errors from GitHub (Octokit) into messages a user can act on.
function fromGitHubError(err) {
  const status = err.status;
  const rateLimited =
    status === 429 ||
    (status === 403 &&
      (err.response?.headers?.['x-ratelimit-remaining'] === '0' || /rate limit/i.test(err.message)));

  if (rateLimited) {
    return new AppError(429, 'GitHub API rate limit reached. Please try again in a few minutes.', 'GITHUB_RATE_LIMIT');
  }
  if (status === 401) {
    return new AppError(401, 'Your GitHub authorization has expired. Please sign in again.', 'GITHUB_UNAUTHORIZED');
  }
  if (status === 404 || status === 403) {
    return new AppError(404, 'Repository not found on GitHub, or you do not have access to it.', 'GITHUB_NOT_FOUND');
  }
  return new AppError(502, 'GitHub API request failed. Please try again.', 'GITHUB_ERROR');
}

function normalize(err) {
  if (err instanceof AppError) return err;
  if (err.name === 'HttpError' && typeof err.status === 'number') return fromGitHubError(err);
  if (err.name === 'GraphqlResponseError') {
    return new AppError(502, 'GitHub GraphQL request failed. Please try again.', 'GITHUB_ERROR');
  }
  if (err.type === 'entity.parse.failed') return new AppError(400, 'Malformed JSON body', 'BAD_JSON');
  if (/^Mongo(Network|ServerSelection|NetworkTimeout)Error$/.test(err.name) || err.name === 'MongooseServerSelectionError') {
    return new AppError(503, "Can't reach the database right now. Check your internet connection and try again.", 'DB_UNAVAILABLE');
  }
  if (err.name === 'CastError') return new AppError(400, `Invalid value for ${err.path}`, 'BAD_REQUEST');
  if (err.code === 11000) return new AppError(409, 'Duplicate record', 'DUPLICATE');
  return new AppError(500, 'Something went wrong on our side.', 'INTERNAL_ERROR');
}

// Centralized error handler: every error response has the shape { error: { message, code } }.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const appError = normalize(err);
  if (appError.status >= 500 && !env.isTest) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }
  res.status(appError.status).json({ error: { message: appError.message, code: appError.code } });
}
