import { createServer } from 'node:http';
import { env } from './config/env';
import { connectDb, disconnectDb } from './db/connect';
import { startDueDateJob, stopDueDateJob } from './jobs/dueDates.job';
import { logger } from './lib/logger';
import { initRealtime } from './realtime/socket';
import { createApp } from './app';

async function main() {
  await connectDb(env.MONGODB_URI);
  const app = createApp();
  const server = createServer(app);
  initRealtime(server);
  if (!env.DISABLE_JOBS) startDueDateJob();

  server.listen(env.PORT, () => {
    logger.info(`VFI Pulse API listening on :${env.PORT} (${env.NODE_ENV}, storage=${env.STORAGE_DRIVER}, TZ=${env.TZ})`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received — shutting down`);
    stopDueDateJob();
    server.close();
    await disconnectDb().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
