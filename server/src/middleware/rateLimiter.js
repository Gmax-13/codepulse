import { rateLimit } from 'express-rate-limit';

const limiter = (windowMinutes, limit, message) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { message, code: 'RATE_LIMITED' } },
  });

// General API protection.
export const apiLimiter = limiter(15, 500, 'Too many requests. Please slow down and try again shortly.');

// OAuth endpoints.
export const authLimiter = limiter(15, 30, 'Too many sign-in attempts. Please try again later.');

// Sync is expensive (many GitHub API calls), so it gets its own tighter budget.
export const syncLimiter = limiter(15, 10, 'Too many sync requests. Please wait a few minutes.');
