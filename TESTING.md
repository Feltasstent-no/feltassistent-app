# Testing

The test files use their own small harness (they print a summary and fail by throwing or by `process.exit(1)`). They are not Vitest tests.

| Command | Runs | Expected now |
|---|---|---|
| `npm test` | Scorecard and target tests: `scorecard.test.ts`, `program.test.ts`, `program-catalog.test.ts`, `edge-handler.test.ts`, `target-display.test.ts` | 166/166, exit 0 |
| `npm run test:ballistics` | `ballistics-regression.test.ts` | 13/17, exit 1 (4 known failures) |

`scripts/run-harness-tests.mjs` bundles each file with Vite (an existing dev dependency, so `import.meta.env` from `.env` works for `program.test.ts`). It writes the bundle to a temporary folder in `node_modules/.cache`, runs it in its own Node process and deletes the folder afterwards. A file fails if it exits non-zero or prints no recognised summary (`Total: N | Passed: P | Failed: F` or `P/N bestått`). The command exits 1 if any file fails. No extra packages are needed.

To add a file, add it to `SUITES` in the script.
