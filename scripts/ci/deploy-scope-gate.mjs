// Deployment Scope Gate for pull requests. Never deploys anything.
// Env: BASE_REF (e.g. origin/main), PR_LABELS (comma-separated label names).
// Rules:
//  - every changed server function needs a `deploy:<slug>` label (src/lib/dfs/server counts as dfs-sync)
//  - existing migration files may never be modified, renamed or deleted
//  - new migrations need the `db-migration` label and must be additive (no DROP/RENAME/TRUNCATE/DELETE/type change/transaction control)
//  - PROD-ASSET-01: changes to logos, icons, favicon, manifests or index.html need the `scope:prod-assets` label
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fail } from './lib.mjs';

const base = process.env.BASE_REF ?? 'origin/main';
const labels = new Set((process.env.PR_LABELS ?? '').split(',').map((l) => l.trim()).filter(Boolean));
const diff = execFileSync('git', ['diff', '--name-status', '-M', `${base}...HEAD`], { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((l) => l.split('\t'));

const PROD_ASSETS = /^(public\/(logo|icons|assets)\/|public\/favicon\.png$|public\/manifest[^/]*\.json$|index\.html$)/;
const errors = [];
const slugs = new Set();
for (const [status, ...paths] of diff) {
  for (const p of paths) {
    const fn = p.match(/^supabase\/functions\/([^/]+)\//);
    if (fn) slugs.add(fn[1]);
    if (p.startsWith('src/lib/dfs/server/')) slugs.add('dfs-sync');
    if (p.startsWith('supabase/migrations/') && status !== 'A') errors.push(`Eksisterende migrering endret (${status}): ${p}`);
    if (PROD_ASSETS.test(p) && !labels.has('scope:prod-assets')) errors.push(`PROD-ASSET-01: ${p} endret (${status}) uten etiketten scope:prod-assets`);
  }
  if (status === 'A' && paths[0].startsWith('supabase/migrations/')) {
    if (!labels.has('db-migration')) errors.push(`Ny migrering uten etiketten db-migration: ${paths[0]}`);
    const sql = readFileSync(paths[0], 'utf8').replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const banned = [
      [/\bDROP\s+(TABLE|COLUMN|SCHEMA|TYPE)\b/i, 'DROP'],
      [/\bALTER\s+TABLE\s+\S+\s+RENAME\b/i, 'RENAME'],
      [/\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/i, 'typeendring'],
      [/\bTRUNCATE\b/i, 'TRUNCATE'],
      [/\bDELETE\s+FROM\b/i, 'DELETE'],
      [/^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\s*;/im, 'transaksjonskontroll'],
    ];
    for (const [re, name] of banned) if (re.test(sql)) errors.push(`${paths[0]}: ikke-additiv operasjon (${name}) krever separat godkjenning`);
  }
}
for (const slug of slugs) if (!labels.has(`deploy:${slug}`)) errors.push(`Serverfunksjon ${slug} endret uten etiketten deploy:${slug}`);

if (errors.length) fail(errors);
console.log(`Deploy Scope Gate: ${slugs.size ? `godkjent scope ${[...slugs].join(', ')}` : 'ingen serverfunksjoner berørt'}`);
