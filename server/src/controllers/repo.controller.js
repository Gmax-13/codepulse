import { User } from '../models/User.js';
import { Repo } from '../models/Repo.js';
import * as github from '../services/githubService.js';
import { syncRepository } from '../services/syncService.js';
import { generateArchitecture } from '../services/architectureService.js';
import { decrypt } from '../services/cryptoService.js';
import { AppError } from '../utils/AppError.js';

async function loadAccessToken(userId) {
  const user = await User.findById(userId).select('+accessToken');
  if (!user) throw new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  return decrypt(user.accessToken);
}

/** GET /api/repos — the user's GitHub repositories, merged with local sync status. */
export async function listRepos(req, res) {
  const token = await loadAccessToken(req.user.id);
  const [githubRepos, localRepos] = await Promise.all([
    github.listUserRepos(token),
    Repo.find({ userId: req.user.id }).lean(),
  ]);

  const localById = new Map(localRepos.map((r) => [r.githubRepoId, r]));
  const repos = githubRepos.map((repo) => {
    const local = localById.get(repo.githubRepoId);
    return {
      ...repo,
      repoId: local?._id ?? null,
      syncStatus: local?.syncStatus ?? 'idle',
      lastSyncedAt: local?.lastSyncedAt ?? null,
    };
  });
  res.json({ repos });
}

/** GET /api/repos/:repoId — one tracked repo (ownership checked by middleware). */
export function getRepo(req, res) {
  res.json({ repo: req.repo });
}

/**
 * POST /api/repos/:owner/:repo/sync — confirm the user can access the repo on GitHub,
 * register it if new, then sync its last year of activity.
 */
export async function syncRepo(req, res) {
  const { owner, repo: name } = req.validated.params;
  const token = await loadAccessToken(req.user.id);

  // Throws (→ 404) if the repo doesn't exist or the user can't access it on GitHub.
  const ghRepo = await github.getRepository(token, owner, name);

  const repo = await Repo.findOneAndUpdate(
    { userId: req.user.id, githubRepoId: ghRepo.githubRepoId },
    { $set: { fullName: ghRepo.fullName, owner: ghRepo.owner, name: ghRepo.name, isPrivate: ghRepo.isPrivate } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  const result = await syncRepository(repo._id, token);
  res.json({ repo: await Repo.findById(repo._id), ...result });
}

/** POST /api/repos/:repoId/architecture — (re)generate the architecture diagram on demand. */
export async function createArchitecture(req, res) {
  const token = await loadAccessToken(req.user.id);
  res.json(await generateArchitecture(req.repo, token));
}
