// Shared helpers for the CI check scripts (Node built-ins only).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

export const ROOT = process.cwd();

export function toPosix(p) {
  return p.split(sep).join('/');
}

export function walk(dir, skip = () => false) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = toPosix(relative(ROOT, full));
    if (skip(rel)) continue;
    if (statSync(full).isDirectory()) out.push(...walk(full, skip));
    else out.push(rel);
  }
  return out;
}

export function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function readSums(path) {
  const map = new Map();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([0-9a-f]{64})\s+(.+)$/);
    if (m) map.set(m[2], m[1]);
  }
  return map;
}

export function fail(lines) {
  for (const l of lines) console.error(`FEIL: ${l}`);
  process.exit(1);
}
