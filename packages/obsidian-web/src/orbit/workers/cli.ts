import { getWorkerIntervalMs } from '../core/config';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { runOrbitWorkerPass } from './scheduler';

let shuttingDown = false;
let loopTimer: ReturnType<typeof setTimeout> | null = null;

async function main(): Promise<void> {
  const runOnce = process.env.ORBIT_WORKER_ONCE === 'true' || process.argv.includes('--once');
  const intervalMs = getWorkerIntervalMs();
  const db = openOrbitDb();
  const repo = new OrbitRepository(db);

  let consecutiveErrors = 0;

  const executeTick = async (): Promise<void> => {
    if (shuttingDown) return;

    try {
      const report = await runOrbitWorkerPass(repo);
      consecutiveErrors = 0;
      console.log(
        `[ORBIT Worker] users=${report.usersProcessed} embeddings=${report.embeddingsGenerated} purged=${report.eventsPurged} errors=${report.errors.length}`
      );
      if (report.errors.length > 0) {
        console.warn('[ORBIT Worker] Pass warnings:', report.errors);
      }
    } catch (err) {
      consecutiveErrors += 1;
      console.error(
        `[ORBIT Worker] Pass failed (attempt ${consecutiveErrors}):`,
        err instanceof Error ? err.message : String(err)
      );
    }

    if (runOnce || shuttingDown) {
      closeOrbitDb();
      return;
    }

    const backoffMs =
      consecutiveErrors > 0
        ? Math.min(intervalMs * 4, intervalMs * 2 ** Math.min(consecutiveErrors, 3))
        : intervalMs;

    loopTimer = setTimeout(() => {
      void executeTick();
    }, backoffMs);
  };

  const handleShutdown = (signal: string) => {
    shuttingDown = true;
    console.log(`[ORBIT Worker] Received ${signal}, shutting down gracefully...`);
    if (loopTimer) clearTimeout(loopTimer);
    closeOrbitDb();
    process.exit(0);
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));

  await executeTick();
}

void main();
