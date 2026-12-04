#!/usr/bin/env node
/**
 * Minimal host updater webhook daemon for source-built Docker Compose Reel deployments.
 *
 * Binds strictly to loopback by default (`127.0.0.1:9095`) and authenticates POST/GET triggers
 * using a constant-time comparison against `REEL_UPDATE_WEBHOOK_TOKEN`.
 *
 * Example Compose service env inside `obsidian`:
 *   REEL_UPDATE_WEBHOOK_URL=http://host.docker.internal:9095/update
 *   REEL_UPDATE_WEBHOOK_TOKEN=<shared-secret>
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const HOST = process.env.REEL_WEBHOOK_HOST || '127.0.0.1';
const PORT = Number.parseInt(process.env.REEL_WEBHOOK_PORT || '9095', 10);
const TOKEN = process.env.REEL_UPDATE_WEBHOOK_TOKEN?.trim() || '';
const BRANCH = /^[A-Za-z0-9._/-]+$/.test(process.env.REEL_UPDATE_BRANCH || 'main')
  ? process.env.REEL_UPDATE_BRANCH || 'main'
  : 'main';
const REPO_DIR = path.resolve(process.env.REEL_REPO_DIR || process.cwd());
const COMPOSE_FILE = path.join(
  REPO_DIR,
  'packaging',
  'docker',
  'obsidian',
  'docker-compose.obsidian.yml'
);

function resolveComposeArgs() {
  const customList = process.env.REEL_COMPOSE_FILES
    ?.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const files =
    customList && customList.length > 0
      ? customList.map((entry) => path.resolve(REPO_DIR, entry))
      : [
          COMPOSE_FILE,
          ...['docker-compose.override.yml', 'docker-compose.prod.yml']
            .map((name) => path.join(REPO_DIR, name))
            .filter((candidate) => fs.existsSync(candidate))
        ];

  const args = ['compose'];
  const envFile = path.join(REPO_DIR, '.env');
  if (fs.existsSync(envFile)) {
    args.push('--env-file', envFile);
  }
  for (const file of files) {
    args.push('-f', file);
  }
  args.push('up', '-d', '--build');
  return args;
}

if (!TOKEN || TOKEN.length < 16) {
  console.error(
    'Refusing to start update-webhook.mjs: set REEL_UPDATE_WEBHOOK_TOKEN to a strong secret (>= 16 chars).'
  );
  process.exit(1);
}

if (!fs.existsSync(COMPOSE_FILE)) {
  console.error(`Compose file not found at ${COMPOSE_FILE}. Set REEL_REPO_DIR to the Reel repo root.`);
  process.exit(1);
}

function timingSafeBearerMatch(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const supplied = authHeader.slice('Bearer '.length).trim();
  const expectedBuf = Buffer.from(TOKEN, 'utf8');
  const suppliedBuf = Buffer.from(supplied, 'utf8');
  if (expectedBuf.length !== suppliedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, suppliedBuf);
}

let inFlight = false;

async function runUpdate() {
  inFlight = true;
  try {
    console.log(`[reel-updater] Fetching & pulling origin/${BRANCH} in ${REPO_DIR}…`);
    await execFileAsync('git', ['fetch', 'origin', BRANCH], { cwd: REPO_DIR, timeout: 60_000 });
    await execFileAsync('git', ['pull', '--ff-only', 'origin', BRANCH], {
      cwd: REPO_DIR,
      timeout: 60_000
    });

    const { stdout: shaOut } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
      cwd: REPO_DIR,
      timeout: 10_000
    });
    const nextSha = shaOut.trim();

    console.log(`[reel-updater] Rebuilding & restarting Docker stack for ${nextSha.slice(0, 7)}…`);
    await execFileAsync('docker', resolveComposeArgs(), {
      cwd: REPO_DIR,
      env: {
        ...process.env,
        REEL_BUILD_SHA: nextSha,
        REEL_BUILD_TIME: new Date().toISOString()
      },
      timeout: 15 * 60_000
    });
    console.log(`[reel-updater] Stack updated cleanly to ${nextSha.slice(0, 7)}.`);
  } catch (err) {
    console.error('[reel-updater] Update failed:', err instanceof Error ? err.message : err);
  } finally {
    inFlight = false;
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, updating: inFlight }));
    return;
  }

  if ((req.method === 'POST' || req.method === 'GET') && urlPath === '/update') {
    if (!timingSafeBearerMatch(req.headers.authorization)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    if (inFlight) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Update already in progress' }));
      return;
    }

    void runUpdate();
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ accepted: true, message: 'Reel update started' }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, HOST, () => {
  console.log(`[reel-updater] Listening on http://${HOST}:${PORT}/update (repo: ${REPO_DIR})`);
});
