// Compares SHA-256 of every server function file with the recorded baseline.
// Usage: node scripts/ci/verify-function-checksums.mjs [--report]
//   default  : exit 1 on any difference (CI)
//   --report : list differences only (planning a deploy scope)
// After an approved deploy, regenerate the baseline file and commit it together with the deploy record.
import { fail, readSums, sha256, walk } from './lib.mjs';

const BASELINE = 'scripts/ci/baseline/functions.sha256';
const report = process.argv.includes('--report');
const expected = readSums(BASELINE);
const actual = new Map(walk('supabase/functions').map((f) => [f, sha256(f)]));

const diffs = [];
for (const [file, hash] of actual) {
  if (!expected.has(file)) diffs.push(`ny fil: ${file}`);
  else if (expected.get(file) !== hash) diffs.push(`endret: ${file}`);
}
for (const file of expected.keys()) if (!actual.has(file)) diffs.push(`fjernet: ${file}`);

const slugs = [...new Set(diffs.map((d) => d.split('supabase/functions/')[1]?.split('/')[0]).filter(Boolean))];
if (!diffs.length) {
  console.log(`Serverfunksjoner: ${actual.size} filer samsvarer med ${BASELINE}`);
} else if (report) {
  console.log(`Berørte funksjoner: ${slugs.join(', ')}\n${diffs.join('\n')}`);
} else {
  fail([...diffs, `Berørte funksjoner: ${slugs.join(', ')}. Krever godkjent deploy-scope og oppdatert ${BASELINE}.`]);
}
