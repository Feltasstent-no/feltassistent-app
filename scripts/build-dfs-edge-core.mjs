// Bundles the pure DFS server logic (src/lib/dfs/server) into the dfs-sync edge function, which cannot import from src.
// Run after changing anything under src/lib/dfs: node scripts/build-dfs-edge-core.mjs
// `--check` only compares a fresh bundle with the committed file (used by CI) and writes nothing.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const outfile = path.join(root, 'supabase/functions/dfs-sync/core.js');

const result = await build({
  stdin: {
    contents: [
      "export { runDfsSync } from './src/lib/dfs/server/sync-job';",
      "export { checkSchedulerSecret, handleSchedulerHeartbeat, runSyncJob, SCHEDULER_SECRET_HEADER } from './src/lib/dfs/server/scheduler';",
      "export { fetchDfsDocument } from './src/lib/dfs/server/legacy-dfs-adapter';",
      "export { DFS_ADAPTER_VERSION, DFS_FETCH_LIMITS } from './src/lib/dfs/server/fetch-policy';",
    ].join('\n'),
    resolveDir: root,
    sourcefile: 'dfs-edge-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  mainFields: ['module', 'main'],
  outfile,
  write: !checkOnly,
  banner: { js: '// GENERERT av scripts/build-dfs-edge-core.mjs – ikke rediger manuelt.' },
  legalComments: 'none',
  logLevel: 'warning',
});
if (checkOnly) {
  const fresh = result.outputFiles[0].text;
  if (fresh !== readFileSync(outfile, 'utf8')) {
    console.error('dfs-sync/core.js avviker fra src/lib/dfs/server – kjør node scripts/build-dfs-edge-core.mjs og vurder deploy-scope.');
    process.exit(1);
  }
  console.log('dfs-sync/core.js samsvarer med kildekoden');
} else {
  console.log('dfs-sync/core.js bygget');
}
