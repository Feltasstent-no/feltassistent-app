// Runs the harness suites and compares with the test baseline.
// Main suite: no failures and at least the baseline count. Ballistics: only the known failures.
import { spawnSync } from 'node:child_process';
import { fail, readJson } from './lib.mjs';

const baseline = readJson('scripts/ci/baseline/tests.json');

function runSuite(name) {
  const run = spawnSync(process.execPath, ['scripts/run-harness-tests.mjs', name], { encoding: 'utf8' });
  const output = `${run.stdout}${run.stderr}`;
  const m = output.match(new RegExp(`${name}: (\\d+)/(\\d+) bestått`));
  if (!m) {
    console.log(output);
    fail([`Fant ingen oppsummering for testsettet ${name}`]);
  }
  return { output, passed: Number(m[1]), total: Number(m[2]) };
}

const errors = [];
const main = runSuite('scorecard');
const minMain = baseline.scorecard.minPassed;
if (main.total - main.passed > baseline.scorecard.allowedFailures) errors.push(`Hovedtester: ${main.total - main.passed} feilet`);
if (main.passed < minMain) errors.push(`Hovedtester: ${main.passed} bestått < baseline ${minMain}`);
console.log(`Hovedtester: ${main.passed}/${main.total} (baseline ${minMain})`);

const bal = runSuite('ballistics');
const failures = [...bal.output.matchAll(/^\[FAIL\] (.+)$/gm)].map((m) => m[1].trim());
const unknown = failures.filter((f) => !baseline.ballistics.knownFailures.includes(f));
if (unknown.length) errors.push(`Nye ballistikkfeil: ${unknown.join('; ')}`);
if (bal.passed < baseline.ballistics.minPassed) errors.push(`Ballistikk: ${bal.passed} bestått < baseline ${baseline.ballistics.minPassed}`);
console.log(`Ballistikk: ${bal.passed}/${bal.total} (kjente feil: ${failures.length - unknown.length})`);

if (errors.length) {
  console.log(main.output);
  fail(errors);
}
