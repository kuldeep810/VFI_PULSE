import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { pinoHttp } from 'pino-http';
import { env } from './config/env';
import { errorHandler, notFound } from './lib/http';
import { logger } from './lib/logger';
import { authenticate } from './middleware/auth';
import { authRouter } from './routes/auth.routes';
import { messagesRouter } from './routes/messages.routes';
import { draftsRouter, notificationsRouter, settingsRouter } from './routes/misc.routes';
import { activityRouter, ticketsRouter } from './routes/tickets.routes';
import { usersRouter } from './routes/users.routes';
import { storage } from './services/storage.service';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Nginx
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': ["'self'", 'data:', 'blob:'],
          'connect-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          // Only force HTTPS once the site is actually served over HTTPS (COOKIE_SECURE).
          'upgrade-insecure-requests': env.cookieSecure ? [] : null,
        },
      },
      hsts: env.cookieSecure ? undefined : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(compression());
  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => !req.url?.startsWith('/api') || req.url === '/api/health' },
        // One compact line per request: no headers, cookies or bodies in the logs.
        serializers: {
          req: (req) => ({ method: req.method, url: req.url, ip: req.remoteAddress }),
          res: (res) => ({ status: res.statusCode }),
        },
      }),
    );
  }
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // ---- API
  const api = Router();
  api.use(rateLimit({ windowMs: 60_000, limit: env.isTest ? 100_000 : 600, standardHeaders: 'draft-7', legacyHeaders: false }));

  api.get('/health', async (_req, res) => {
    const db = mongoose.connection.readyState === 1;
    const files = await storage.health().catch(() => false);
    res.status(db && files ? 200 : 503).json({ ok: db && files, db, storage: files, driver: env.STORAGE_DRIVER, time: new Date().toISOString() });
  });

  api.use('/auth', authRouter);

  const secured = Router();
  secured.use(authenticate);
  secured.use('/tickets', ticketsRouter);
  secured.use('/activity', activityRouter);
  secured.use('/users', usersRouter);
  secured.use('/settings', settingsRouter);
  secured.use('/notifications', notificationsRouter);
  secured.use('/messages', messagesRouter);
  secured.use('/drafts', draftsRouter);
  api.use(secured);

  api.use((_req, _res, next) => next(notFound('API route not found')));
  app.use('/api', api);

  // ---- Web app (built React client) in production
  const clientDist = resolve(process.cwd(), '../client/dist');
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1y', immutable: true, setHeaders: (res, path) => {
      if (path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    } }));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(resolve(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
