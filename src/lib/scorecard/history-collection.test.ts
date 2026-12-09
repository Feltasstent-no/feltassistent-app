import { groupSourceImages, originalNumberLabel, primaryImportId, signedUrlNeedsRenewal, type SessionImportSummary, type StoredSourceImage } from './history-sources';
import { latestObservations, summarizeCollectionCost } from './collection-lab';
import { consolidate } from './consolidation';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import type { CollectionImage, StoredObservation } from './collection-service';
import type { ScorecardAiUsage } from './ai-contract';
import type { TrainingSeries } from '../../types/database';

/*
 * History with several imports and originals, signed link renewal, and the lab's cost and
 * consolidation summary. All data is SYNTHETIC; no AI calls, no network, no database.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

const imp = (id: string, o: Partial<SessionImportSummary> = {}): SessionImportSummary => ({
  id,
  storage_path: null,
  original_filename: `${id}.jpg`,
  confirmed_at: '2026-01-01T10:00:00Z',
  import_kind: 'collection',
  import_mode: 'new_session',
  source_type: null,
  source_id: null,
  source_system: 'unknown',
  ...o,
});
const img = (id: string, importId: string, order: number): StoredSourceImage => ({ id, import_id: importId, image_order: order, storage_path: `u/${id}.jpg`, original_filename: `${id}.jpg` });
const series = (id: string, order: number, o: Partial<TrainingSeries> = {}): TrainingSeries =>
  ({ id, order_index: order, original_label: null, program_series_ref: null, source_image_id: null, scorecard_import_id: null, ...o }) as TrainingSeries;

test('første import er hovedimport; supplement erstatter den aldri', () => {
  eq(primaryImportId([imp('a'), imp('b', { import_mode: 'supplement_saved' })]), 'a');
  eq(primaryImportId([imp('s', { import_mode: 'supplement_active' })]), null, 'manuell økt med supplement');
  eq(primaryImportId([imp('legacy', { import_mode: undefined, import_kind: 'single' })]), 'legacy', 'eldre import uten modus');
});

test('flere originaler grupperes per import med serier per bilde', () => {
  const groups = groupSourceImages(
    [imp('a', { source_type: 'monitor' }), imp('b', { import_mode: 'supplement_saved', source_type: 'scorecard' })],
    [img('i2', 'a', 2), img('i1', 'a', 1), img('i3', 'b', 1)],
    [series('s1', 0, { source_image_id: 'i1', original_label: 'Serie 1' }), series('s2', 1, { source_image_id: 'i2' }), series('s3', 2, { source_image_id: 'i3', program_series_ref: 'Omg 2' })],
  );
  eq(groups.map((g) => [g.label, g.sourceLabel, g.images.map((i) => [i.order, i.seriesNames])]), [
    ['Opprinnelig import', 'Elektronisk monitor', [[1, ['Serie 1']], [2, ['Serie 2']]]],
    ['Supplement 1', 'Gravlapp', [[1, ['Omg 2']]]],
  ]);
});

test('eldre enkeltbildeimport vises med sitt ene originalbilde', () => {
  const groups = groupSourceImages([imp('old', { import_kind: 'single', storage_path: 'u/old.jpg' })], [], [series('s1', 0, { scorecard_import_id: 'old' })]);
  eq(groups.map((g) => g.images.map((i) => [i.id, i.storagePath, i.seriesNames])), [[['old', 'u/old.jpg', ['Serie 1']]]]);
});

test('import uten lagrede bilder gir ingen tom gruppe', () => {
  eq(groupSourceImages([imp('a')], [], []), []);
});

test('originalnummer: 21–25 vises som område; mangler ett vises ingenting', () => {
  eq(originalNumberLabel([25, 21, 23, 22, 24].map((n) => ({ original_shot_number: n }))), '21–25');
  eq(originalNumberLabel([21, 23].map((n) => ({ original_shot_number: n }))), '21, 23');
  eq(originalNumberLabel([{ original_shot_number: 21 }, { original_shot_number: null }]), null, 'ufullstendig');
  eq(originalNumberLabel([]), null, 'tom');
});

test('signerte lenker fornyes før de går ut', () => {
  const t0 = 1_000_000;
  eq(signedUrlNeedsRenewal(t0, t0 + 200_000, 300), false);
  eq(signedUrlNeedsRenewal(t0, t0 + 270_000, 300), true, 'innenfor margin');
  eq(signedUrlNeedsRenewal(t0, t0 + 600_000, 300), true, 'etter appbytte');
  eq(signedUrlNeedsRenewal(0, t0, 300), true, 'aldri hentet');
});

const usage = (cost: number | null, model = 'gpt-test'): ScorecardAiUsage =>
  ({ model, inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, estimatedCostUsd: cost, durationMs: null }) as ScorecardAiUsage;
const cImg = (id: string, order: number): CollectionImage => ({ id, order, storagePath: `u/${id}`, sha256: id, status: 'analyzed', fileName: id, sizeBytes: 1, mimeType: 'image/jpeg' }) as CollectionImage;
const obs = (id: string, imageId: string, origin: StoredObservation['origin'], cost: number | null, createdAt: string, sum = 90): StoredObservation => {
  const r = createEmptyScorecard();
  r.series = [{ ...createSeries('counting', 'Serie 1'), seriesNumber: 1, reportedSum: sum, shots: [] }];
  return { id, imageId, origin, model: origin === 'ai' ? 'gpt-test' : null, promptVersion: null, reading: r, panelIndex: null, usage: origin === 'ai' ? usage(cost) : null, createdAt };
};

test('kostnad per bilde og analyse; gjenbruk og manuell koster ingenting', () => {
  const c = summarizeCollectionCost(
    [cImg('b', 2), cImg('a', 1)],
    [obs('1', 'a', 'ai', 0.002, '2026-01-01T10:00:00Z'), obs('2', 'a', 'ai', 0.003, '2026-01-01T10:01:00Z'), obs('3', 'b', 'reused', null, '2026-01-01T10:02:00Z')],
  );
  eq(c.images.map((i) => [i.order, i.analyses, i.aiCalls, i.costUsd !== null ? Math.round(i.costUsd * 1e6) : null]), [[1, 2, 2, 5000], [2, 1, 0, 0]]);
  eq([c.analyses, c.aiCalls, c.reused, Math.round((c.costUsd ?? 0) * 1e6)], [3, 2, 1, 5000]);
});

test('ukjent kostnad på en AI-lesing gir ukjent total, ikke 0', () => {
  const c = summarizeCollectionCost([cImg('a', 1)], [obs('1', 'a', 'ai', null, '2026-01-01T10:00:00Z')]);
  eq([c.images[0].costUsd, c.costUsd], [null, null]);
});

test('sammenstilling bruker siste lesing per bilde og legger ikke sammen gjentatte lesinger', () => {
  const images = [cImg('a', 1), cImg('b', 2)];
  const o = [obs('1', 'a', 'ai', 0.001, '2026-01-01T10:00:00Z', 88), obs('2', 'a', 'ai', 0.001, '2026-01-01T10:05:00Z', 90), obs('3', 'b', 'reused', null, '2026-01-01T10:06:00Z', 90)];
  const latest = latestObservations(images, o);
  eq(latest.map((l) => [l.imageOrder, l.result.series[0].reportedSum]), [[1, 90], [2, 90]]);
  const merged = consolidate(latest);
  eq([merged.result.series.length, merged.result.series[0].reportedSum, merged.conflicts.length], [1, 90, 0], 'overlapp gir én serie');
});

test('supplement: nye skudd 26–30 fra et senere bilde blir egen serie, eksisterende 21–25 dobles ikke', () => {
  const mk = (nums: number[]) => {
    const r = createEmptyScorecard();
    r.series = [{ ...createSeries('counting', ''), seriesNumber: null, expectedShotCount: 5, reportedSum: null, shots: nums.map((n) => ({ ...createShot('10'), shotNumber: n })) }];
    return r;
  };
  const merged = consolidate([
    { imageId: 'a', imageOrder: 1, result: mk([21, 22, 23, 24, 25]) },
    { imageId: 'b', imageOrder: 2, result: mk([21, 22, 23, 24, 25]) },
    { imageId: 'c', imageOrder: 3, result: mk([26, 27, 28, 29, 30]) },
  ]);
  eq(merged.result.series.map((s) => s.shots.map((x) => x.shotNumber)), [[21, 22, 23, 24, 25], [26, 27, 28, 29, 30]]);
});

let failed = 0;
for (const c of cases) {
  try {
    c.run();
    console.log(`[PASS] ${c.name}`);
  } catch (e) {
    failed += 1;
    console.log(`[FAIL] ${c.name}: ${(e as Error).message}`);
  }
}
console.log(`Total: ${cases.length} | Passed: ${cases.length - failed} | Failed: ${failed}`);
if (failed > 0) process.exitCode = 1;
