import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const pkgRoot = path.resolve(import.meta.dirname, '..');
const distDir = path.join(pkgRoot, 'dist-worker');

fs.rmSync(distDir, { recursive: true, force: true });

execFileSync(
  process.platform === 'win32' ? 'cmd.exe' : 'pnpm',
  process.platform === 'win32'
    ? ['/c', 'pnpm', 'exec', 'tsc', '-p', 'tsconfig.worker.json']
    : ['exec', 'tsc', '-p', 'tsconfig.worker.json'],
  {
    cwd: pkgRoot,
    stdio: 'inherit'
  }
);

function walkJsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(full);
    }
  }
  return results;
}

function resolveRelativeWithJs(fileDir, specifier) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return specifier;
  }
  if (specifier.endsWith('.js') || specifier.endsWith('.mjs') || specifier.endsWith('.json')) {
    return specifier;
  }
  const asFile = path.resolve(fileDir, `${specifier}.js`);
  if (fs.existsSync(asFile)) {
    return `${specifier}.js`;
  }
  const asIndex = path.resolve(fileDir, specifier, 'index.js');
  if (fs.existsSync(asIndex)) {
    return `${specifier.replace(/\/+$/, '')}/index.js`;
  }
  return `${specifier}.js`;
}

const files = walkJsFiles(distDir);
for (const file of files) {
  const dir = path.dirname(file);
  const source = fs.readFileSync(file, 'utf8');
  const rewritten = source
    .replace(
      /(from\s+['"])(\.\.?\/[^'"]+)(['"])/g,
      (_, prefix, spec, suffix) => `${prefix}${resolveRelativeWithJs(dir, spec)}${suffix}`
    )
    .replace(
      /(import\s*\(\s*['"])(\.\.?\/[^'"]+)(['"]\s*\))/g,
      (_, prefix, spec, suffix) => `${prefix}${resolveRelativeWithJs(dir, spec)}${suffix}`
    );
  if (rewritten !== source) {
    fs.writeFileSync(file, rewritten, 'utf8');
  }
}

console.log(`Built ORBIT worker bundle cleanly (${files.length} JS modules) -> ${distDir}`);
