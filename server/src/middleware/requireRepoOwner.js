import { Repo } from '../models/Repo.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * Loads the repo referenced by a validated `repoId` (route param or query)
 * and ensures it belongs to the signed-in user. Responds 404 (not 403) so
 * other users' repo ids are not revealed.
 */
export const requireRepoOwner = asyncHandler(async (req, res, next) => {
  const repoId = req.validated?.params?.repoId ?? req.validated?.query?.repoId;
  const repo = repoId ? await Repo.findOne({ _id: repoId, userId: req.user.id }) : null;
  if (!repo) throw new AppError(404, 'Repository not found.', 'REPO_NOT_FOUND');
  req.repo = repo;
  next();
});
