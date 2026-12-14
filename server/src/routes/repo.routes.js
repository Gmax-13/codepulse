import { Router } from 'express';
import { z } from 'zod';
import * as repos from '../controllers/repo.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireRepoOwner } from '../middleware/requireRepoOwner.js';
import { syncLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a valid id');
// GitHub owner/repo names: letters, digits, '-', '_', '.'
const githubName = z.string().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/, 'contains invalid characters');

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(repos.listRepos));
router.get('/:repoId', validate({ params: z.object({ repoId: objectId }) }), requireRepoOwner, repos.getRepo);
router.post(
  '/:repoId/architecture',
  syncLimiter,
  validate({ params: z.object({ repoId: objectId }) }),
  requireRepoOwner,
  asyncHandler(repos.createArchitecture)
);
router.post(
  '/:owner/:repo/sync',
  syncLimiter,
  validate({ params: z.object({ owner: githubName, repo: githubName }) }),
  asyncHandler(repos.syncRepo)
);

export default router;
