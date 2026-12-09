// Verifies that the required Git exclusions are present; Bolt workspace restores can reset .gitignore.
import { readFileSync } from 'node:fs';
import { fail } from './lib.mjs';

const REQUIRED = [
  'node_modules',
  'dist',
  '.env',
  '.env.*',
  '!.env.example',
  '*.local',
  'supabase/.temp/',
  '.tmp-*',
  '.v3/',
  '_privat/',
  '_baseline/',
  'public-clean/',
  'public-assets/',
  'public/*.pdf',
  'public/*.html',
  'public/*.txt',
  'public/Screenshot*',
  'public/image*.png',
  '*.zip',
];

const lines = new Set(readFileSync('.gitignore', 'utf8').split('\n').map((l) => l.trim()));
const missing = REQUIRED.filter((r) => !lines.has(r));
if (missing.length) fail(missing.map((m) => `.gitignore mangler påkrevd linje: ${m}`));
console.log(`.gitignore: alle ${REQUIRED.length} påkrevde ekskluderinger finnes`);
