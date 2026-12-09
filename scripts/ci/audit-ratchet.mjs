// No new high/critical vulnerabilities and no increased severity compared with the baseline.
import { spawnSync } from 'node:child_process';
import { fail, readJson } from './lib.mjs';

const RANK = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };
const baseline = readJson('scripts/ci/baseline/audit.json').known;
const run = spawnSync('npm', ['audit', '--json'], { encoding: 'utf8', shell: process.platform === 'win32' });
let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  fail(['npm audit ga ikke gyldig svar (nettverk?)']);
}

const errors = [];
for (const [pkg, v] of Object.entries(report.vulnerabilities ?? {})) {
  if (RANK[v.severity] < RANK.high) continue;
  const known = baseline[pkg];
  if (!known) errors.push(`Ny ${v.severity}-sårbarhet: ${pkg}`);
  else if (RANK[v.severity] > RANK[known]) errors.push(`${pkg}: alvorlighetsgrad økt fra ${known} til ${v.severity}`);
}
if (errors.length) fail(errors);
const m = report.metadata?.vulnerabilities ?? {};
console.log(`npm audit: ingen nye high/critical (nå: ${m.high ?? 0} high, ${m.critical ?? 0} critical – registrert som funn)`);
