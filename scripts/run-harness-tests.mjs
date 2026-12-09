// Runs the project's self-reporting test files (custom harness, not Vitest).
// Each file is bundled with Vite (so import.meta.env from .env works) and run in its own Node process.
// Exit code is non-zero if any file fails or prints no recognisable summary.
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const SUITES = {
  scorecard: [
    'src/lib/scorecard/scorecard.test.ts',
    'src/lib/scorecard/program.test.ts',
    'src/lib/scorecard/program-catalog.test.ts',
    'src/lib/scorecard/edge-handler.test.ts',
    'src/lib/target-display.test.ts',
    'src/lib/scorecard/import.test.ts',
    'src/lib/app-env.test.ts',
    'src/lib/stripe-return-origin.test.ts',
    'src/lib/scorecard/history-view.test.ts',
    'src/lib/scorecard/result-import.test.ts',
    'src/lib/scorecard/multi-image.test.ts',
    'src/lib/scorecard/history-collection.test.ts',
    'src/lib/scorecard/monitor-import.test.ts',
    'src/lib/scorecard/kongsberg-monitor.test.ts',
    'src/lib/scorecard/review-step.test.tsx',
    'src/lib/scorecard/history-ux.test.tsx',
    'src/lib/p2b71.test.tsx',
    'src/lib/p2b72.test.tsx',
    'src/lib/p2b73.test.tsx',
    'src/lib/p2b73b.test.tsx',
    'src/lib/p2b8c.test.tsx',
    'src/lib/p2b8b.test.tsx',
    'src/lib/p2b8a.test.tsx',
    'src/lib/p3a2.test.tsx',
    'src/lib/p3a3.test.tsx',
    'src/lib/p3a3b.test.tsx',
    'src/lib/p3a4.test.ts',
    'src/lib/p3a4-edge.test.ts',
    'src/lib/p3a4-beta.test.ts',
    'src/lib/p3a42-scheduler.test.ts',
    'src/lib/p3a5.test.ts',
    'src/lib/profile-save.test.ts',
    'src/lib/image-metadata.test.ts',
  ],
  ballistics: ['src/lib/ballistics-regression.test.ts'],
};

const suite = process.argv[2] ?? 'scorecard';
const files = SUITES[suite];
if (!files) {
  console.error(`Ukjent testsett "${suite}". Gyldige: ${Object.keys(SUITES).join(', ')}`);
  process.exit(2);
}

function parseSummary(output) {
  const total = output.match(/Total: (\d+) \| Passed: (\d+) \| Failed: (\d+)/);
  if (total) return { passed: Number(total[2]), total: Number(total[1]) };
  const ratio = output.match(/(\d+)\/(\d+) bestått/);
  if (ratio) return { passed: Number(ratio[1]), total: Number(ratio[2]) };
  return null;
}

// Inside node_modules so bundled tests resolve installed packages (e.g. @supabase/supabase-js).
const cacheRoot = resolve('node_modules/.cache');
mkdirSync(cacheRoot, { recursive: true });
const outDir = mkdtempSync(join(cacheRoot, 'harness-tests-'));
let passed = 0;
let total = 0;
let failedFiles = 0;

try {
  for (const file of files) {
    const name = basename(file, '.ts');
    await build({
      configFile: false,
      root: process.cwd(),
      logLevel: 'error',
      esbuild: { jsx: 'automatic' },
      build: {
        ssr: resolve(file),
        outDir: join(outDir, name),
        emptyOutDir: true,
        minify: false,
        rollupOptions: { output: { entryFileNames: 'test.mjs' } },
      },
    });
    const run = spawnSync(process.execPath, [join(outDir, name, 'test.mjs')], { encoding: 'utf8' });
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
    const summary = parseSummary(output);
    const ok = run.status === 0 && summary !== null && summary.passed === summary.total;
    if (!ok) {
      failedFiles += 1;
      console.log(output.trimEnd());
    }
    if (summary) {
      passed += summary.passed;
      total += summary.total;
    }
    console.log(`${ok ? 'OK  ' : 'FEIL'} ${file}${summary ? ` (${summary.passed}/${summary.total})` : ' (ingen oppsummering)'}`);
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

console.log(`\n${suite}: ${passed}/${total} bestått, ${failedFiles} av ${files.length} filer feilet`);
process.exit(failedFiles > 0 ? 1 : 0);
