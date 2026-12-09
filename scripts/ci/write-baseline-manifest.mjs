// Writes SHA-256 manifests for the versioned source tree and (if present) the build.
// Usage: node scripts/ci/write-baseline-manifest.mjs   (run `npm run build` first for the build manifest)
// docs/p4-baseline/ is excluded so the baseline documents can quote the manifest hashes.
import { existsSync, writeFileSync } from 'node:fs';
import { sha256, walk } from './lib.mjs';

const OUT_DIR = 'docs/p4-baseline';
const SOURCE_OUT = `${OUT_DIR}/SOURCE-SHA256.txt`;
const BUILD_OUT = `${OUT_DIR}/BUILD-SHA256.txt`;
const SKIP_DIRS = ['node_modules', '.git', 'dist', '_privat', '_baseline', 'public-clean', 'public-assets', 'supabase/.temp', 'supabase/.branches', OUT_DIR];

const skip = (rel) =>
  SKIP_DIRS.some((d) => rel === d || rel.startsWith(`${d}/`)) ||
  rel.startsWith('.tmp-') ||
  (/^\.env(\..+)?$/.test(rel) && rel !== '.env.example') ||
  rel.endsWith('.zip');

const lines = (files) => files.sort().map((f) => `${sha256(f)}  ${f}`).join('\n') + '\n';

const source = walk('.', skip);
writeFileSync(SOURCE_OUT, lines(source));
console.log(`${SOURCE_OUT}: ${source.length} filer`);

if (existsSync('dist')) {
  const build = walk('dist');
  writeFileSync(BUILD_OUT, lines(build));
  console.log(`${BUILD_OUT}: ${build.length} filer`);
}
