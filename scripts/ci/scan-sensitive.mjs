// Scans files that would be versioned or published for secrets and personal data.
// Usage: node scripts/ci/scan-sensitive.mjs [dir] [--local]
// Default target is the repository root with ignored folders skipped. `--local` also skips the
// git-ignored .env and *.zip that legitimately exist in the Bolt workspace; CI runs without it.
import { readFileSync, statSync } from 'node:fs';
import { ROOT, fail, readJson, walk } from './lib.mjs';

const args = process.argv.slice(2);
const local = args.includes('--local');
const target = args.find((a) => !a.startsWith('--')) ?? '.';
const LOCAL_SKIP = /^(\.env|[^/]+\.zip)$/;
const SKIP = /^(node_modules|\.git|dist|dist-ssr|_privat|_baseline|public-clean|public-assets|supabase\/\.temp|\.tmp-[^/]*|scripts\/ci\/baseline\/sensitive-allow\.json)(\/|$)/;
const BINARY = /\.(png|jpe?g|gif|webp|ico|wav|mp3|pdf|woff2?|ttf|zip)$/i;
const FORBIDDEN_FILES = /(^|\/)(\.env(\..+)?|.*\.pem|.*\.key|.*\.p12|.*\.zip)$/;

const SECRET_PATTERNS = [
  ['JWT / Supabase-nøkkel', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['Stripe-nøkkel', /\b(sk|rk|pk)_(live|test)_[0-9A-Za-z]{10,}/],
  ['Stripe webhook-hemmelighet', /\bwhsec_[0-9A-Za-z]{10,}/],
  ['Privat nøkkel', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Database-URL med passord', /postgres(ql)?:\/\/[^:\s/]+:[^@\s]{6,}@/],
  ['AWS-nøkkel', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub-token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['Supabase-token', /\bsbp_[a-f0-9]{30,}/],
  ['AI-nøkkel', /\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}/],
];
const PII_PATTERNS = [
  ['E-postadresse', /[A-Za-z0-9._%+-]+@(?!example\.(com|no|org)\b|test\.(no|com)\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['Mulig fødselsnummer', /(?<![\w-])(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])\d{2}\s?\d{5}(?![\w-])/],
];

const allow = readJson('scripts/ci/baseline/sensitive-allow.json').entries;
const isAllowed = (file, label, match) =>
  (label === 'JWT / Supabase-nøkkel' && isPublicAnonKey(match)) ||
  allow.some((a) => (a.file === file || a.file === '*') && a.label === label && (!a.match || match.includes(a.match)));

// The Supabase anon key is public by design (it ships in every browser bundle); RLS protects the data.
function isPublicAnonKey(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return payload.role === 'anon';
  } catch {
    return false;
  }
}

const root = target === '.' ? ROOT : `${ROOT}/${target}`;
const files = statSync(root).isDirectory() ? walk(root, (rel) => target === '.' && (SKIP.test(rel) || (local && LOCAL_SKIP.test(rel)))) : [target];
const findings = [];
for (const file of files) {
  if (FORBIDDEN_FILES.test(file) && !file.endsWith('.env.example')) {
    findings.push(`${file}: filtypen skal ikke versjoneres eller publiseres`);
    continue;
  }
  if (BINARY.test(file)) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const [label, re] of [...SECRET_PATTERNS, ...PII_PATTERNS]) {
      const m = line.match(re);
      if (m && !isAllowed(file, label, m[0])) findings.push(`${file}:${i + 1}: ${label}`);
    }
  });
}
if (findings.length) fail(findings);
console.log(`Sensitiv skanning: ${files.length} filer, ingen funn`);
