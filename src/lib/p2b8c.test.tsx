import { renderToStaticMarkup } from 'react-dom/server';
import { ScorecardCropDialog } from '../components/scorecard-lab/ScorecardCropDialog';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import { buildHistoryView } from './scorecard/history-view';
import { cropsOnShownImages, resolveSeriesImages, type StoredImageState } from './scorecard/history-sources';
import { preparePayload } from './scorecard/import-service';
import {
  aiCropsFromResult,
  applyCropOverrides,
  cropImageId,
  cropsFromResult,
  initialLabSession,
  labReducer,
  withConfirmedCrops,
  type CropRect,
  type LabSession,
} from './scorecard/lab-session';
import { classifyScorecard, initialClassification } from './scorecard/program';
import type { ScorecardResult, ScorecardSeries } from './scorecard/types';

/*
 * P2-B.8 milepæl C: varige originalutsnitt. «logikk» kaller funksjoner direkte, «statisk markup» rendrer til
 * statisk HTML. Ingen nettleser, database, lagring eller AI-kall; bildene er falske objekter.
 */

type TestCase = { name: string; run: () => void | Promise<void> };
const cases: TestCase[] = [];
const test = (name: string, run: () => void | Promise<void>) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function ok(cond: boolean, label: string) {
  if (!cond) throw new Error(label);
}

const AI = { x: 0.1, y: 0.2, w: 0.4, h: 0.3, uncertain: false };
const MANUAL: CropRect = { x: 0.15, y: 0.25, w: 0.3, h: 0.3 };

function ser(label: string, imageId: string | null, region: typeof AI | null = AI): ScorecardSeries {
  const list = ['10', '9', 'X', '8', '10'];
  return {
    ...createSeries('counting', label),
    expectedShotCount: list.length,
    sourceImageId: imageId,
    targetRegion: region,
    shots: list.map((n, i) => ({ ...createShot(n), shotNumber: i + 1, sourceImageId: imageId })),
  };
}
const result = (series: ScorecardSeries[]): ScorecardResult => ({ ...createEmptyScorecard(), vendor: 'kongsberg', series });
const history = (r: ScorecardResult) => buildHistoryView({ program_id: 'free', program_snapshot: null, confirmed_result: JSON.parse(JSON.stringify(r)), classification: { programId: 'free', overrides: {} } });

function labWith(r: ScorecardResult): LabSession {
  const image = { url: 'blob:x', file: new Blob(), info: { sha256: 'abc', width: 1000, height: 800 } } as unknown as LabSession['image'];
  const s = labReducer(initialLabSession, { type: 'image_uploaded', image: image! });
  return labReducer(s, { type: 'ai_loaded', imageSha256: 'abc', result: r, usage: {} as never, promptVersion: 'v3', readerWarnings: [] });
}

test('logikk: manuelt utsnitt lagres som bekreftet utsnitt; AI-forslaget beholdes urørt', () => {
  const r = result([ser('Serie 1', 'img-1')]);
  const id = r.series[0].id;
  const saved = withConfirmedCrops(r, applyCropOverrides(cropsFromResult(r), { [id]: MANUAL }));
  eq(saved.series[0].confirmedCrop, { status: 'manual', rect: { x: 0.15, y: 0.25, w: 0.3, h: 0.3 }, sourceImageId: 'img-1' });
  eq(saved.series[0].targetRegion, AI, 'AI-forslaget');
  eq(r.series[0].confirmedCrop, undefined, 'originalen endres ikke');
});

test('logikk: brukerens utsnitt har prioritet etter lagring og i historikken', () => {
  const r = result([ser('Serie 1', 'img-1'), ser('Serie 2', 'img-2')]);
  const saved = withConfirmedCrops(r, applyCropOverrides(cropsFromResult(r), { [r.series[0].id]: MANUAL }));
  const crops = history(saved).targets!.crops;
  eq(crops[r.series[0].id], { ...MANUAL, source: 'manual' }, 'manuelt');
  eq(crops[r.series[1].id], { x: 0.1, y: 0.2, w: 0.4, h: 0.3, source: 'ai', uncertain: false }, 'AI på serie 2');
});

test('logikk: bare AI-forslag gir ikke bekreftet utsnitt; fjernet utsnitt gir helt bilde', () => {
  const r = result([ser('Serie 1', 'img-1'), ser('Serie 2', 'img-2')]);
  const saved = withConfirmedCrops(r, applyCropOverrides(cropsFromResult(r), { [r.series[1].id]: null }));
  eq(saved.series[0].confirmedCrop, undefined, 'ingen beslutning lagres');
  eq(saved.series[1].confirmedCrop, { status: 'removed', rect: null, sourceImageId: 'img-2' });
  eq(Object.keys(history(saved).targets!.crops), [r.series[0].id], 'serie 2 vises som helt bilde');
});

test('logikk: gjenoppretting av AI-forslaget fjerner brukerens utsnitt (enkeltbilde)', () => {
  const r = result([ser('Serie 1', null)]);
  const id = r.series[0].id;
  let s = labWith(r);
  s = labReducer(s, { type: 'crop_set', seriesId: id, rect: MANUAL });
  eq(s.result!.crops[id].source, 'manual');
  eq(withConfirmedCrops(s.result!.current, s.result!.crops).series[0].confirmedCrop?.status, 'manual');
  s = labReducer(s, { type: 'crop_restore', seriesId: id });
  eq(s.result!.crops[id], aiCropsFromResult(r)[id], 'AI-forslaget er tilbake');
  eq(withConfirmedCrops(s.result!.current, s.result!.crops).series[0].confirmedCrop, undefined, 'ingenting bekreftet');
});

test('logikk: gjenoppretting i flerbildeflyt (overstyring fjernes)', () => {
  const r = result([ser('Serie 1', 'img-1')]);
  const id = r.series[0].id;
  const overrides: Record<string, CropRect | null> = { [id]: MANUAL };
  const { [id]: _drop, ...restored } = overrides;
  eq(applyCropOverrides(cropsFromResult(r), restored)[id], aiCropsFromResult(r)[id]);
});

test('logikk: gjenoppretting uten AI-forslag gir helt bilde, ikke et konstruert utsnitt', () => {
  const r = result([ser('Serie 1', null, null)]);
  const id = r.series[0].id;
  let s = labReducer(labWith(r), { type: 'crop_set', seriesId: id, rect: MANUAL });
  s = labReducer(s, { type: 'crop_restore', seriesId: id });
  eq(s.result!.crops[id], undefined);
});

test('logikk: kildebildet følger utsnittet; utsnitt tegnes bare på bildet det ble laget på', () => {
  const a = ser('Serie 1', 'img-1');
  const b = { ...ser('Serie 2', 'img-2'), confirmedCrop: { status: 'manual' as const, rect: MANUAL, sourceImageId: 'img-2' } };
  const crops = cropsFromResult(result([a, b]));
  eq([cropImageId(a), cropImageId(b)], ['img-1', 'img-2']);
  const shown: Record<string, string | null> = { [a.id]: 'img-1', [b.id]: 'img-3' };
  eq(Object.keys(cropsOnShownImages([a, b], crops, (id) => shown[id])), [a.id], 'serie 2 vises på et annet bilde');
});

test('logikk: flere bilder per serie – eget bilde først; feiler det, vises helt reservebilde', () => {
  const s = ser('Serie 1', 'img-1');
  s.shots[4] = { ...s.shots[4], directionSourceImageId: 'img-2' };
  const ready = (v: string): StoredImageState<string> => ({ state: 'ready', image: v });
  const both = resolveSeriesImages(s, { 'img-1': ready('A'), 'img-2': ready('B') }, ['img-1', 'img-2']);
  eq([both.imageId, both.extras.map((e) => e.label)], ['img-1', ['Bilde 2']]);
  const fallback = resolveSeriesImages(s, { 'img-1': { state: 'failed' }, 'img-2': ready('B') }, ['img-1', 'img-2']);
  eq(fallback.imageId, 'img-2');
  eq(cropsOnShownImages([s], cropsFromResult(result([s])), () => fallback.imageId), {}, 'utsnittet fra bilde 1 tegnes ikke på bilde 2');
});

test('logikk: midlertidig lastefeil er ikke manglende dokumentasjon', () => {
  const s = ser('Serie 1', 'img-1');
  const r = resolveSeriesImages(s, { 'img-1': { state: 'failed' } }, ['img-1']);
  eq([r.documented, r.status, r.image], [true, 'failed', null]);
});

test('logikk: ugyldige lagrede rammer ignoreres', () => {
  const bad = [
    { status: 'manual' as const, rect: { x: 0.8, y: 0.1, w: 0.5, h: 0.2 }, sourceImageId: null },
    { status: 'manual' as const, rect: { x: -1, y: 0, w: 0.2, h: 0.2 }, sourceImageId: null },
    { status: 'manual' as const, rect: null, sourceImageId: null },
  ];
  bad.forEach((c, i) => {
    const s = { ...ser('Serie 1', null), confirmedCrop: c };
    eq(cropsFromResult(result([s]))[s.id].source, 'ai', `ramme ${i + 1} faller tilbake til AI-forslaget`);
  });
});

test('logikk: lagret innhold beholder utsnittet; resultatidentiteten endres ikke av utsnitt', async () => {
  const r = result([ser('Serie 1', 'img-1')]);
  const saved = withConfirmedCrops(r, { [r.series[0].id]: { ...MANUAL, source: 'manual' } });
  const classified = classifyScorecard(saved, initialClassification);
  const opts = { sessionType: 'training' as const, title: 'Test', sessionDate: '2026-12-05', weaponId: null, notes: null };
  const withCrop = await preparePayload(saved, classified, initialClassification, opts);
  const without = await preparePayload(r, classifyScorecard(r, initialClassification), initialClassification, opts);
  ok(withCrop.ok && without.ok, 'begge kan lagres');
  if (!withCrop.ok || !without.ok) return;
  eq(withCrop.payload.confirmed_result.series[0].confirmedCrop?.status, 'manual');
  eq(withCrop.payload.result_fingerprint, without.payload.result_fingerprint, 'samme fingeravtrykk');
  eq(withCrop.payload.totals, without.payload.totals, 'samme summer');
});

test('statisk markup: utsnittsdialogen viser AI-forslag og «Gjenopprett AI-forslag» etter justering', () => {
  const image = { url: 'blob:x', info: { width: 1000, height: 800 } };
  const suggestion: CropRect = { ...AI, source: 'ai' };
  const adjusted = renderToStaticMarkup(
    <ScorecardCropDialog image={image} seriesName="Serie 1" initial={{ ...MANUAL, source: 'manual' }} suggestion={suggestion} onSave={() => undefined} onRestore={() => undefined} onClose={() => undefined} />,
  );
  ok(adjusted.includes('Gjenopprett AI-forslag'), 'gjenopprett-knapp');
  ok(adjusted.includes('justert av deg'), 'status');
  const fresh = renderToStaticMarkup(
    <ScorecardCropDialog image={image} seriesName="Serie 1" initial={suggestion} suggestion={suggestion} onSave={() => undefined} onRestore={() => undefined} onClose={() => undefined} />,
  );
  ok(fresh.includes('AI-forslag') && !fresh.includes('Gjenopprett AI-forslag'), 'urørt forslag uten gjenopprett-knapp');
});

void (async () => {
  let failed = 0;
  for (const c of cases) {
    try {
      await c.run();
      console.log(`[PASS] ${c.name}`);
    } catch (e) {
      failed += 1;
      console.log(`[FAIL] ${c.name}: ${(e as Error).message}`);
    }
  }
  console.log(`Total: ${cases.length} | Passed: ${cases.length - failed} | Failed: ${failed}`);
  if (failed > 0) process.exitCode = 1;
})();
