# Backlog after P2-A.3

Registered at the P2-A.3 final closure. None of these items has been fixed. Each one is a separate task.

## 1. 53 TypeScript errors in the training modules
- TrainingDetail.tsx 43, TrainingList.tsx 8, TrainingSeriesCard.tsx 2.
- Mostly TS2339/TS2551 against `TrainingEntry`, which is missing `class_code`, `distance_m`, `position`, `shots_total`, `score`, `inner_hits` and `hits` (these exist in the migration).
- Must be fixed before P2-B links scorecards to training.

## 2. Missing database types for training_sessions and training_series
- `src/types/database.ts` is hand-written and has drifted from the migrations.
- There are no row types for `training_sessions`/`training_series`; `training-session-service.ts` exports only `CreateSessionParams`.
- `createClient` in `src/lib/supabase.ts` has no `Database` generic, so queries are not type-checked.
- Suggested: generate the types from the schema instead of maintaining them by hand.

## 3. Other TypeScript errors
- 239 errors in total at P2-A.3 (no earlier baseline exists). About 186 are outside the training modules, including the 34 in item 5.
- Main groups: `WeaponBarrel` (29), `CompetitionStage` (28) and `Weapon` (12) type drift; null safety (TS18047/TS18048, 19); unused variables (TS6133, 42).
- Do not fix with `any` or `@ts-ignore`.

## 4. Four failing ballistics tests
- `npm run test:ballistics`: 13/17, exit 1.
- Failing: Norma 6.5 DL average wind, max wind, 94% within 2 clicks, and BC 0.6 / V0 800 zero at 300 m.
- These are calibration deviations in the ballistics engine. They are not hidden or changed.

## 5. Unused CompetitionRun.old.tsx
- Not referenced anywhere; accounts for 34 of the TypeScript errors.
- Can be deleted after the owner confirms.

## 6. Possible split of large programme files
- `program.ts` (about 810 lines) and `program-catalog.ts` (about 730 lines).
- Each file has one purpose today. Only split them if they become hard to navigate, for example by moving 2026 history into its own file.

## 7. Remaining source verification of programme metadata
- Fixed series and final times for 2027 (all `null`, `needs_confirmation`). The owner will supply verified times separately.
- Ørskog Haustminiatyr details (`partially_verified`).
- Sighter rules for Landsskytterstevnet (not covered).
- Shot count for Åpen omgang (`partially_verified`).
- Ola Five (5 shots / 60 s) checked against Skytterboka 2027 (`partially_verified`).
- Status can now be set per class, series and final round (`verification`/`timeVerification` on `ClassVariant`, `SeriesSpec` and `OmgangSpec`, read with `verificationFor`). Verified values should be entered at the most specific level they apply to.
