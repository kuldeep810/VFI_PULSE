import { logger } from '../lib/logger';
import { runUnreadMessageCheck } from '../services/message-mail.service';
import { runDueDateCheck } from '../services/ticket.service';

const timers: NodeJS.Timeout[] = [];

/** Runs `check` soon after start and then on an interval. A slow run is never overlapped by the next. */
function every(intervalMs: number, name: string, check: () => Promise<number>) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const count = await check();
      if (count) logger.info({ count }, `${name} sent notifications`);
    } catch (err) {
      logger.error({ err }, `${name} failed`);
    } finally {
      running = false;
    }
  };
  timers.push(setTimeout(tick, 5_000), setInterval(tick, intervalMs));
}

export function startJobs() {
  every(60_000, 'Due-date check', () => runDueDateCheck());
  every(5 * 60_000, 'Unread message check', () => runUnreadMessageCheck());
}

export function stopJobs() {
  timers.splice(0).forEach((t) => clearInterval(t));
}
