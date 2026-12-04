import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getOrbitDbPath } from '../core/config';
import { runMigrations } from './migrations';

const openHandles = new Map<string, DatabaseSync>();
let dbGeneration = 0;

export function getOrbitDbGeneration(): number {
  return dbGeneration;
}

function configurePragmas(db: DatabaseSync, isMemory: boolean): void {
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA temp_store = MEMORY;');
}

export function openOrbitDb(explicitPath?: string): DatabaseSync {
  const dbPath = explicitPath ?? getOrbitDbPath();
  const key = dbPath === ':memory:' ? `:memory:${openHandles.size}` : path.resolve(dbPath);

  if (dbPath !== ':memory:') {
    const existing = openHandles.get(key);
    if (existing) {
      return existing;
    }
    fs.mkdirSync(path.dirname(key), { recursive: true });
  }

  const db = new DatabaseSync(dbPath === ':memory:' ? ':memory:' : key);
  configurePragmas(db, dbPath === ':memory:');
  runMigrations(db);

  if (dbPath !== ':memory:') {
    openHandles.set(key, db);
  }
  return db;
}

export function closeOrbitDb(explicitPath?: string): void {
  if (!explicitPath) {
    if (openHandles.size > 0) {
      dbGeneration += 1;
    }
    for (const [k, db] of openHandles.entries()) {
      try {
        db.close();
      } catch {
        // Ignore close errors during shutdown.
      }
      openHandles.delete(k);
    }
    return;
  }

  const key = path.resolve(explicitPath);
  const existing = openHandles.get(key);
  if (existing) {
    dbGeneration += 1;
    try {
      existing.close();
    } catch {
      // Ignore close errors.
    }
    openHandles.delete(key);
  }
}
