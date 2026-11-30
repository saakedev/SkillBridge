import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type { Config } from './config/env';
import { githubProvider, type GitHubProvider } from './lib/github';
import { authRoutes } from './routes/auth';
import { userRoutes } from './routes/users';
import { profileRoutes } from './routes/profiles';
import { skillRoutes } from './routes/skills';
import { dashboardRoutes } from './routes/dashboard';
import { mcpRoutes } from './routes/mcp';
import { errorHandler } from './middleware/errorHandler';

export function createApp(config: Config, github: GitHubProvider = githubProvider(config)) {
  const app = express();
  app.locals.config = config;
  app.disable('x-powered-by');
  if (config.trustLoopbackProxy) app.set('trust proxy', 'loopback');
  app.use(helmet());
  app.use(cors({
    origin: (origin, done) => done(null, origin === config.frontendOrigin),
    credentials: true,
  }));
  app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.get('/health', (_req, res) => {
    res.json({ status: 'healthy', timestamp: new Date().toISOString(), version: '1.0.0' });
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (config.mode === 'production' && !req.secure) {
      res.status(403).json({ error: 'HTTPS required' });
      return;
    }
    next();
  });
  app.use('/api/auth', express.json({ limit: '16kb' }), authRoutes(config, github));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/users', userRoutes);
  app.use('/api/profiles', profileRoutes);
  app.use('/api/skills', skillRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/mcp', mcpRoutes);
  app.use((_req, res) => { res.status(404).json({ error: 'Not Found' }); });
  app.use(errorHandler);
  return app;
}
