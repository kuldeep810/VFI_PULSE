import { logger } from '../lib/logger';
import { runDueDateCheck } from '../services/ticket.service';

let timer: NodeJS.Timeout | null = null;
let running = false;

/** Every minute: notify "deadline approaching" and mark overdue tickets (same cadence as the prototype). */
export function startDueDateJob(intervalMs = 60_000) {
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const n = await runDueDateCheck();
      if (n) logger.info({ count: n }, 'Due-date check sent notifications');
    } catch (err) {
      logger.error({ err }, 'Due-date check failed');
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 5_000);
  timer = setInterval(tick, intervalMs);
}

export function stopDueDateJob() {
  if (timer) clearInterval(timer);
  timer = null;
}
