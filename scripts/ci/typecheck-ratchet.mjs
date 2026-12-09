// Type errors may not increase in total or in any single file compared with the P4-B.0 baseline.
import { spawnSync } from 'node:child_process';
import { fail, readJson } from './lib.mjs';

const baseline = readJson('scripts/ci/baseline/typecheck.json');
const run = spawnSync('npx', ['tsc', '--noEmit', '-p', 'tsconfig.app.json'], { encoding: 'utf8', shell: process.platform === 'win32' });
const output = `${run.stdout}${run.stderr}`;
const counts = {};
for (const m of output.matchAll(/^(.+?)\(\d+,\d+\): error TS\d+/gm)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
const total = Object.values(counts).reduce((a, b) => a + b, 0);

const errors = [];
if (total > baseline.total) errors.push(`Typefeil totalt ${total} > baseline ${baseline.total}`);
for (const [file, n] of Object.entries(counts)) {
  const allowed = baseline.files[file] ?? 0;
  if (n > allowed) errors.push(`${file}: ${n} typefeil > baseline ${allowed}`);
}
if (errors.length) {
  console.log(output);
  fail(errors);
}
console.log(`Typekontroll: ${total} typefeil (baseline ${baseline.total}), ingen fil har økt`);
