import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import repoRoutes from './routes/repo.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

/** Builds the Express app (no network listener — keeps it testable). */
export function createApp() {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY); // so rate limiting sees real client IPs behind proxies
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL, credentials: true })); // only our frontend, with cookies
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', apiLimiter);

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/repos', repoRoutes);
  app.use('/api/analytics', analyticsRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
