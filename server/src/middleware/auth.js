import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export const AUTH_COOKIE = 'cp_session';

export const authCookieOptions = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'lax',
  path: '/',
};

export function signSession(userId) {
  return jwt.sign({ sub: String(userId) }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
    algorithm: 'HS256',
  });
}

export function setSessionCookie(res, userId) {
  const token = signSession(userId);
  const { exp } = jwt.decode(token);
  res.cookie(AUTH_COOKIE, token, { ...authCookieOptions, expires: new Date(exp * 1000) });
}

/** Protects routes: requires a valid JWT in the httpOnly session cookie. */
export function requireAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return next(new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED'));

  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = { id: payload.sub };
    next();
  } catch {
    next(new AppError(401, 'Your session has expired. Please sign in again.', 'UNAUTHENTICATED'));
  }
}
