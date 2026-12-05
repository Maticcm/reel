import { getOrbitDbPath, getWorkerIntervalMs } from '../core/config';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { runOrbitWorkerPass } from './scheduler';

let shuttingDown = false;
let loopTimer: ReturnType<typeof setTimeout> | null = null;
let activeTick: Promise<void> | null = null;

async function main(): Promise<void> {
  const runOnce = process.env.ORBIT_WORKER_ONCE === 'true' || process.argv.includes('--once');
  const intervalMs = getWorkerIntervalMs();
  const dbPath = getOrbitDbPath();
  const db = openOrbitDb(dbPath);
  const repo = new OrbitRepository(db);

  let consecutiveErrors = 0;

  const scheduleTick = (): Promise<void> => {
    const current = (async () => {
      if (shuttingDown) return;

      try {
        const report = await runOrbitWorkerPass(repo, undefined, { dbPathHint: dbPath });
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
        void scheduleTick();
      }, backoffMs);
    })().finally(() => {
      if (activeTick === current) {
        activeTick = null;
      }
    });
    activeTick = current;
    return current;
  };

  const handleShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[ORBIT Worker] Received ${signal}, shutting down gracefully...`);
    if (loopTimer) {
      clearTimeout(loopTimer);
      loopTimer = null;
    }
    if (activeTick) {
      await Promise.race([activeTick, new Promise((resolve) => setTimeout(resolve, 5000))]);
    }
    closeOrbitDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void handleShutdown('SIGINT'));
  process.on('SIGTERM', () => void handleShutdown('SIGTERM'));

  await scheduleTick();
}

void main();
