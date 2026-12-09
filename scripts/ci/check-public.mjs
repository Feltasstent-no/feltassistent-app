// Ensures only approved app resources are in public/ (and, with `dist`, in the build output).
// Usage: node scripts/ci/check-public.mjs [public|dist]
import { existsSync } from 'node:fs';
import { ROOT, fail, readSums, walk } from './lib.mjs';

const target = process.argv[2] ?? 'public';
const approved = new Set([...readSums('scripts/ci/baseline/public.sha256').keys()].map((p) => p.replace(/^public\//, '')));
const FORBIDDEN = /\.(pdf|html?|txt|csv|xlsx?|docx?|zip|sql|env|pem|key)$|(^|\/)(Screenshot|image( copy)*)[^/]*\.(png|jpe?g)$/i;

if (!existsSync(target)) fail([`Mappen ${target}/ finnes ikke (kjør build først for dist).`]);

const errors = [];
for (const rel of walk(`${ROOT}/${target}`)) {
  const p = rel.replace(new RegExp(`^${target}/`), '');
  if (target === 'dist') {
    if (p === 'index.html' || p === 'robots.txt' || /^assets\/index-[\w-]+\.(js|css)$/.test(p)) continue;
  }
  if (!approved.has(p)) errors.push(`${target}/${p} er ikke en godkjent app-ressurs (se scripts/ci/baseline/public.sha256)`);
  else if (FORBIDDEN.test(p)) errors.push(`${target}/${p} har en filtype som ikke skal publiseres`);
}
if (errors.length) fail(errors);
console.log(`${target}/: kun godkjente app-ressurser`);
