import crypto from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import * as github from '../services/githubService.js';
import { encrypt, safeEqual } from '../services/cryptoService.js';
import { AUTH_COOKIE, authCookieOptions, setSessionCookie } from '../middleware/auth.js';
import { AppError } from '../utils/AppError.js';

const STATE_COOKIE = 'cp_oauth_state';
const stateCookieOptions = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'lax', // must survive the top-level redirect back from GitHub
  path: '/api/auth',
};

const callbackQuery = z.object({
  code: z.string().min(1).max(200),
  state: z.string().min(1).max(200),
});

const loginErrorRedirect = (res, reason) => res.redirect(`${env.CLIENT_URL}/login?error=${reason}`);

/** GET /api/auth/github — start OAuth: store a random state in a short-lived cookie, redirect to GitHub. */
export function startGithubLogin(req, res) {
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie(STATE_COOKIE, state, { ...stateCookieOptions, maxAge: 10 * 60 * 1000 });
  res.redirect(github.buildAuthorizeUrl(state));
}

/**
 * GET /api/auth/github/callback — verify state, exchange the code for a token,
 * upsert the user with the token encrypted, and set the session cookie.
 * This is a browser navigation, so failures redirect to the login page with a reason.
 */
export async function githubCallback(req, res, next) {
  const expectedState = req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE, stateCookieOptions);

  if (req.query.error) return loginErrorRedirect(res, 'access_denied'); // user cancelled on GitHub

  const parsed = callbackQuery.safeParse(req.query);
  if (!parsed.success) return loginErrorRedirect(res, 'invalid_request');

  const { code, state } = parsed.data;
  if (!expectedState || !safeEqual(expectedState, state)) return loginErrorRedirect(res, 'invalid_state');

  try {
    const token = await github.exchangeCodeForToken(code);
    const profile = await github.getAuthenticatedUser(token);
    const user = await User.findOneAndUpdate(
      { githubId: profile.githubId },
      { $set: { username: profile.username, name: profile.name, avatar: profile.avatar, accessToken: encrypt(token) } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    setSessionCookie(res, user.id);
    res.redirect(`${env.CLIENT_URL}/repos`);
  } catch (err) {
    if (err instanceof AppError || err.name === 'HttpError') return loginErrorRedirect(res, 'github_error');
    next(err);
  }
}

/** GET /api/auth/me — the signed-in user's public profile (never the token). */
export async function getMe(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  res.json({ user: { id: user.id, username: user.username, name: user.name, avatar: user.avatar } });
}

/** POST /api/auth/logout */
export function logout(req, res) {
  res.clearCookie(AUTH_COOKIE, authCookieOptions);
  res.status(204).end();
}
