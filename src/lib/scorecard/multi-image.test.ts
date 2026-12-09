import { consolidate, seriesKeyOf, type ImageObservation } from './consolidation';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { buildFinalizePayload, payloadSourceOf, type ImportOptions } from './import-payload';
import { importErrorMessage, type ImportBackend, type RpcResult } from './import-service';
import { acceptPanelCandidate, addCollectionImage, finalizeCollection, openCollection, parseCollectionDuplicates, recordCollectionObservation, type PanelCandidateRow } from './collection-service';
import { runQueue } from './read-queue';
import { classifyScorecard, type ClassificationInput } from './program';
import { sessionTotals } from '../session-totals';
import type { LabImage } from './lab-session';
import type { ScorecardResult, ScorecardSeries } from './types';

/*
 * Multi-image import: consolidation, payload schema 2 and the collection flow against an in-memory
 * stand-in backend. All data is SYNTHETIC. No AI calls and no network; live database checks are run
 * separately in Bolt DEV and are not claimed here.
 */

type TestCase = { name: string; run: () => void | Promise<void> };
const cases: TestCase[] = [];
const test = (name: string, run: TestCase['run']) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

type Shot = string | [string, number];
function ser(label: string, o: { n?: number | null; shots?: Shot[]; sum?: number | null; inner?: number | null; count?: number | null; kind?: 'counting' | 'sighter' }): ScorecardSeries {
  const shots = (o.shots ?? []).map((s) => {
    const [notation, num] = typeof s === 'string' ? [s, null] : s;
    return { ...createShot(notation), shotNumber: num };
  });
  return {
    ...createSeries(o.kind ?? 'counting', label),
    seriesNumber: o.n ?? null,
    expectedShotCount: o.count === undefined ? (shots.length || null) : o.count,
    reportedSum: o.sum ?? null,
    reportedInnerTens: o.inner ?? null,
    shots,
  };
}
function card(series: ScorecardSeries[], over: Partial<ScorecardResult> = {}): ScorecardResult {
  const base = createEmptyScorecard();
  return { ...base, vendor: 'kongsberg', metadata: { ...base.metadata, shooterName: 'Test Skytter', date: '2026-12-02' }, series, ...over };
}
const obs = (order: number, result: ScorecardResult): ImageObservation => ({ imageId: `img-${order}`, imageOrder: order, result });
const TEN = ['10', '10', '10', '10', '10', '10', '10', '9', '9', '9'];

/* ---------- consolidation ---------- */

test('overlapp: samme serie i to bilder lagres én gang', () => {
  const a = card([ser('Serie 1', { n: 1, shots: TEN, sum: 97 }), ser('Serie 2', { n: 2, shots: TEN, sum: 97 })]);
  const b = card([ser('Serie 2', { n: 2, shots: TEN, sum: 97 }), ser('Serie 3', { n: 3, sum: 95, count: 10 })]);
  const c = consolidate([obs(1, a), obs(2, b)]);
  eq(c.result.series.map((s) => [s.label, s.shots.length, s.reportedSum]), [['Serie 1', 10, 97], ['Serie 2', 10, 97], ['Serie 3', 0, 95]]);
  eq([c.conflicts.length, c.unresolved], [0, 0]);
  assert(c.notes.some((n) => n.includes('Serie 2') && n.includes('én gang')), c.notes.join('|'));
});

test('senere bilde med bare sum overskriver aldri enkeltskudd', () => {
  const a = card([ser('Serie 1', { n: 1, shots: TEN })]);
  const b = card([ser('Serie 1', { n: 1, sum: 97, inner: 2, count: 10 })]);
  const c = consolidate([obs(1, a), obs(2, b)]);
  const s = c.result.series[0];
  eq([s.shots.length, s.reportedSum, s.reportedInnerTens, s.sourceImageId], [10, 97, 2, 'img-1']);
  eq(c.unresolved, 0);
});

test('ulik seriesum mellom bilder blir konflikt; skuddene beholdes', () => {
  const a = card([ser('Serie 1', { n: 1, shots: TEN, sum: 97 })]);
  const b = card([ser('Serie 1', { n: 1, sum: 96, count: 10 })]);
  const c = consolidate([obs(1, a), obs(2, b)]);
  eq([c.conflicts.map((x) => x.id), c.unresolved, c.result.series[0].shots.length], [['reportedSum:counting:1'], 1, 10]);
  const r = consolidate([obs(1, a), obs(2, b)], { 'reportedSum:counting:1': 1 });
  eq([r.unresolved, r.result.series[0].reportedSum, r.result.series[0].shots.length], [0, 96, 10]);
});

test('originalnummer: overlappende skudd 21–25 slås sammen, avvik blir konflikt', () => {
  const a = card([ser('', { count: 5, shots: [['10', 21], ['*10', 22], ['10', 23], ['10', 24], ['9', 25]], sum: 49, inner: 1 })]);
  const b = card([ser('', { count: 5, shots: [['10', 23], ['9', 24], ['9', 25]] })]);
  eq(seriesKeyOf(a.series[0]), 'counting:5', 'nøkkel fra originalnummer');
  const c = consolidate([obs(1, a), obs(2, b)]);
  eq(c.result.series[0].shots.map((s) => s.shotNumber), [21, 22, 23, 24, 25]);
  eq([c.conflicts.map((x) => x.id), c.unresolved], [['shot:counting:5:24'], 1]);
  const r = consolidate([obs(1, a), obs(2, b)], { 'shot:counting:5:24': 0 });
  eq([r.unresolved, r.result.series[0].shots.map((s) => s.notation).join(' ')], [0, '10 *10 10 10 9']);
});

test('akkumulerte totaler legges aldri sammen', () => {
  const a = card([ser('Serie 4', { n: 4, sum: 96, count: 10 })], { reportedTotal: 246, reportedInnerTens: 7 });
  const b = card([ser('Serie 5', { n: 5, shots: TEN })], { reportedTotal: 343, reportedInnerTens: 10 });
  const c = consolidate([obs(2, b), obs(1, a)]);
  eq([c.result.reportedTotal, c.result.reportedInnerTens], [343, 10]);
  assert(c.notes.some((n) => n.includes('ikke lagt sammen')), 'notat om totaler');
});

test('brukerbekreftede verdier overskrives ikke automatisk', () => {
  const a = card([ser('Serie 1', { n: 1, shots: TEN })]);
  const first = consolidate([obs(1, a)]).result;
  const edited = { ...first, series: first.series.map((s) => ({ ...s, shots: s.shots.map((x, i) => (i === 9 ? { ...x, notation: '10' } : x)) })) };
  const c = consolidate([obs(1, a)], {}, edited);
  eq([c.conflicts.length, c.unresolved, c.result.series[0].shots[9].notation], [1, 0, '10']);
  const r = consolidate([obs(1, a)], { [c.conflicts[0].id]: 1 }, edited);
  eq(r.result.series[0].shots[9].notation, '9');
});

test('ulike skyttere gir advarsel; serie uten nummer kobles ikke', () => {
  const a = card([ser('', { shots: TEN })]);
  const b = card([ser('', { shots: TEN })], { metadata: { ...createEmptyScorecard().metadata, shooterName: 'Annen Skytter' } });
  const c = consolidate([obs(1, a), obs(2, b)]);
  eq(c.result.series.length, 2, 'ikke slått sammen uten nøkkel');
  assert(c.warnings.some((w) => w.includes('ulik skytter')), c.warnings.join('|'));
  assert(c.warnings.filter((w) => w.includes('mangler nummer')).length === 2, 'advarsel per serie');
});

test('samme skive alene kobler ikke ulike serier', () => {
  const panel = { index: 0, shooterName: null, club: null, shooterClass: null, lane: '2', targetNumber: 2, seriesProgram: null, visibleSeriesLabel: null, visibleTotal: null, visibleInnerTens: null, accumulatedTotal: null, accumulatedInnerTens: null, region: null, uncertain: false };
  const a = card([ser('Serie 1', { n: 1, shots: TEN })], { panel });
  const b = card([ser('Serie 2', { n: 2, shots: TEN })], { panel });
  eq(consolidate([obs(1, a), obs(2, b)]).result.series.length, 2);
});

test('originale observasjoner endres ikke', () => {
  const a = card([ser('Serie 1', { n: 1, shots: TEN })]);
  const b = card([ser('Serie 1', { n: 1, sum: 90, count: 10 })]);
  const before = JSON.stringify([a, b]);
  consolidate([obs(1, a), obs(2, b)], { 'reportedSum:counting:1': 1 });
  eq(JSON.stringify([a, b]), before);
});

test('blandet kilde og fullstendighet', () => {
  const a = card([ser('Serie 1', { n: 1, sum: 97, count: 10 })], { sourceDetection: { type: 'scorecard', id: 'kongsberg_scorecard', uncertain: false }, completeness: 'complete' });
  const b = card([ser('Serie 2', { n: 2, shots: TEN })], { sourceDetection: { type: 'monitor', id: 'kongsberg_monitor', uncertain: false }, completeness: 'complete' });
  const c = consolidate([obs(1, a), obs(2, b)]);
  eq([c.mixedSource, c.result.sourceDetection?.id, c.result.completeness], [true, 'mixed', 'partial']);
  eq(c.result.sourceDetection?.parts?.map((p) => [p.id, p.imageIds.length]), [['kongsberg_scorecard', 1], ['kongsberg_monitor', 1]]);
  eq(payloadSourceOf(c.result, c.mixedSource).id, 'mixed');
});

/* ---------- payload schema 2 ---------- */

const OPTIONS: ImportOptions = { sessionType: 'range_match', title: 'Test', sessionDate: '2026-12-02', weaponId: null, notes: null };
function buildV(result: ScorecardResult, v2: boolean) {
  const classification: ClassificationInput = {
    programId: '15m-alt1@2027',
    classKey: 'klasse_2',
    overrides: Object.fromEntries(result.series.map((s) => [s.id, { role: 'program' as const }])),
  };
  const classified = classifyScorecard(result, classification);
  const built = buildFinalizePayload(result, classified, classification, OPTIONS, 'f'.repeat(64), v2 ? { source: payloadSourceOf(result, false) } : undefined);
  if (!built.ok) throw new Error(built.errors.join(' | '));
  return built.payload;
}

test('payload v2: originalnummer 21–25 bevares, intern rekkefølge 1–5', () => {
  const r = card([ser('Serie 5', { n: 5, count: 5, shots: [['10', 21], ['*10', 22], ['10', 23], ['10', 24], ['9', 25]], sum: 49, inner: 1 })]);
  r.series[0].sourceImageId = '11111111-1111-4111-8111-111111111111';
  const p = buildV(r, true);
  eq(p.schema_version, '2');
  eq(p.series[0].shots.map((s) => [s.shot_number, s.original_shot_number]), [[1, 21], [2, 22], [3, 23], [4, 24], [5, 25]]);
  eq([p.series[0].source_image_id, p.series[0].shots[0].source_image_id, p.series[0].shot_count_known], ['11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', true]);
  eq([p.totals.main_score, p.totals.main_inner, p.totals.main_shots], [49, 1, 5]);
});

test('payload v2: ukjent innertiere lagres som ukjent, ikke 0; v1 uendret', () => {
  const r = card([ser('Serie 1', { n: 1, sum: 97, count: 10 })]);
  eq(buildV(r, true).series[0].inner_hits, null, 'v2');
  eq(buildV(r, false).series[0].inner_hits, 0, 'v1 (eksisterende kontrakt)');
  eq(buildV(r, false).schema_version, 1);
  assert(!('original_shot_number' in buildV(r, false).series[0]), 'v1 har ingen nye felt');
});

test('payload v2: sum uten antall skudd gir shot_count_known=false, ingen konstruerte skudd', () => {
  const r = card([ser('Serie 1', { n: 1, sum: 291, count: null })]);
  const s = buildV(r, true).series[0];
  eq([s.shot_count, s.shot_count_known, s.score, s.shots.length], [0, false, 291, 0]);
});

test('payload v2: delvis serie med noen enkeltskudd beholder seriesum og leste skudd', () => {
  const r = card([ser('Serie 3', { n: 3, count: 10, sum: 95, shots: [['10', 1], ['9', 2]] })]);
  const s = buildV(r, true).series[0];
  eq([s.shot_count, s.score, s.inner_hits, s.shots.length], [10, 95, null, 2]);
});

/* ---------- session totals ---------- */

test('økttotaler: prøveskudd og tillegg teller ikke; ukjent antall gir ukjent maks', () => {
  const t = sessionTotals(
    [
      { shot_count: 5, score: 49, inner_hits: 1, series_role: 'program' },
      { shot_count: 3, score: 29, inner_hits: 1, series_role: 'sighter' },
      { shot_count: 5, score: 50, inner_hits: 2, series_role: 'extra' },
      { shot_count: 10, score: 96, inner_hits: 3, series_role: null },
    ],
    true,
  );
  eq([t.totalShots, t.totalScore, t.totalInnerHits, t.maxScorePossible], [15, 145, 4, 150]);
  eq(sessionTotals([{ shot_count: 0, score: 50, inner_hits: null, series_role: 'program', shot_count_known: false }], true).maxScorePossible, null);
});

/* ---------- collection flow (stand-in backend) ---------- */

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const image = (sha: string): LabImage => ({
  url: 'blob:x',
  file: new Blob([JPEG], { type: 'image/jpeg' }),
  info: { name: 'bilde.jpg', type: 'image/jpeg', sizeBytes: JPEG.length, width: 10, height: 10, sha256: sha },
});
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function fake(opts: { failUpload?: boolean; finalizeError?: string; maxImages?: number } = {}) {
  const calls: string[] = [];
  const files = new Set<string>();
  const images: { id: string; sha: string; path: string }[] = [];
  let n = 0;
  const ok = (data: unknown): RpcResult => ({ data, error: null });
  const backend: ImportBackend = {
    async rpc(fn, args) {
      calls.push(fn);
      if (fn === 'result_import_open') return ok({ import_id: uuid(1), status: 'pending' });
      if (fn === 'result_import_add_image') {
        const hit = images.find((i) => i.sha === args.p_file_sha256);
        if (hit) return ok({ image_id: hit.id, storage_path: hit.path, image_order: images.indexOf(hit) + 1, status: 'not_analyzed', existing: true });
        if (images.length >= (opts.maxImages ?? 12)) return { data: null, error: { message: 'limit_images' } };
        const id = uuid(100 + ++n);
        images.push({ id, sha: String(args.p_file_sha256), path: `u/${uuid(1)}/image-${id}.jpg` });
        return ok({ image_id: id, storage_path: images[images.length - 1].path, image_order: images.length, status: 'not_analyzed', existing: false });
      }
      if (fn === 'result_import_remove_image') {
        const i = images.findIndex((x) => x.id === args.p_image_id);
        if (i >= 0) images.splice(i, 1);
        return ok(null);
      }
      if (fn === 'result_import_record_observation') return ok({ observation_id: uuid(900) });
      if (fn === 'scorecard_import_finalize') {
        if (opts.finalizeError) return { data: null, error: { message: opts.finalizeError } };
        return ok({ status: 'completed', training_session_id: uuid(500) });
      }
      return ok(null);
    },
    async upload(path) {
      if (opts.failUpload) return { error: { message: 'network' } };
      if (files.has(path)) return { error: { message: 'The resource already exists', statusCode: '409' } };
      files.add(path);
      return { error: null };
    },
    async remove() {
      return { error: null };
    },
  };
  return { backend, calls, files, images };
}

test('samling: åpne, legge til to bilder, samme bilde igjen gjenbrukes, lagre', async () => {
  const f = fake();
  const open = await openCollection(f.backend, uuid(2), 'new_session', null);
  assert(open.ok, 'åpnet');
  const imp = open.ok ? open.value.importId : '';
  const a = await addCollectionImage(f.backend, imp, image('a'.repeat(64)));
  const b = await addCollectionImage(f.backend, imp, image('b'.repeat(64)));
  const again = await addCollectionImage(f.backend, imp, image('a'.repeat(64)));
  assert(a.ok && b.ok && again.ok, 'lagt til');
  eq([a.ok && a.value.order, b.ok && b.value.order, again.ok && again.value.existing, f.files.size, f.images.length], [1, 2, true, 2, 2]);
  const r = card([ser('Serie 1', { n: 1, shots: TEN })]);
  const o = await recordCollectionObservation(f.backend, a.ok ? a.value.id : '', { origin: 'ai', model: 'm', promptVersion: 'v3', reading: r, panelIndex: 0, usage: null, needsReview: false });
  assert(o.ok, 'observasjon');
  const fin = await finalizeCollection(f.backend, imp, buildV(r, true));
  eq(fin, { ok: true, sessionId: uuid(500), alreadyImported: false });
  eq(f.calls.filter((c) => c.includes('analy')).length, 0, 'ingen analysekall i lagringsflyten');
});

test('samling: feilet opplasting fjerner bildet igjen', async () => {
  const f = fake({ failUpload: true });
  const r = await addCollectionImage(f.backend, uuid(1), image('c'.repeat(64)));
  eq([r.ok, f.images.length, f.calls.includes('result_import_remove_image')], [false, 0, true]);
});

test('samling: bildegrense gir lesbar melding', async () => {
  const f = fake({ maxImages: 1 });
  await addCollectionImage(f.backend, uuid(1), image('a'.repeat(64)));
  const r = await addCollectionImage(f.backend, uuid(1), image('b'.repeat(64)));
  eq(r.ok ? '' : r.message, 'Du har nådd maks antall bilder for én import.');
});

test('samling: avvist lagring markerer ikke importen som feilet', async () => {
  const f = fake({ finalizeError: 'invalid_payload: totals_mismatch' });
  const fin = await finalizeCollection(f.backend, uuid(1), buildV(card([ser('Serie 1', { n: 1, shots: TEN })]), true));
  eq([fin.ok, f.calls.includes('scorecard_import_mark_failed')], [false, false]);
});

test('feilmeldinger for nye serverkoder', () => {
  eq(importErrorMessage('duplicate_image'), 'Et av bildene er allerede brukt i en annen lagret import. Fjern det og prøv igjen.');
  eq(importErrorMessage('session_state').startsWith('Økten har feil status'), true);
  eq(importErrorMessage('invalid_reference: session'), 'Økten finnes ikke blant dine økter.');
  eq(importErrorMessage('limit_bytes').startsWith('Bildene er til sammen'), true);
  eq(importErrorMessage('invalid_reference: weapon'), 'Valgt våpen finnes ikke blant dine våpen.');
});

test('«Les alle»: køen holder grensen, går i rekkefølge og stopper ikke ved feil', async () => {
  let running = 0;
  let peak = 0;
  const started: number[] = [];
  const done: number[] = [];
  await runQueue([1, 2, 3, 4, 5], 2, async (id) => {
    started.push(id);
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 5));
    running -= 1;
    if (id === 2) throw new Error('lesing feilet');
    done.push(id);
  });
  eq([peak, started, done.sort()], [2, [1, 2, 3, 4, 5], [1, 3, 4, 5]]);
  const once: number[] = [];
  await runQueue([7], 0, async (id) => void once.push(id));
  eq(once, [7], 'ugyldig grense gir minst én');
});

test('panelvalg gjenopprettes bare når import, bilde, fil, versjon og levetid stemmer', () => {
  const now = Date.parse('2026-06-01T12:00:00Z');
  const image = { id: uuid(21), sha256: 'a'.repeat(64) };
  const row: PanelCandidateRow = {
    image_id: image.id,
    import_id: uuid(20),
    file_sha256: image.sha256,
    ai_model: 'gpt-test',
    prompt_version: 'v3',
    reading_schema_version: 3,
    panels: [createEmptyScorecard(), createEmptyScorecard()],
    usage: null,
    reader_warnings: ['w', 3],
    expires_at: '2026-06-02T12:00:00Z',
  };
  const ok = acceptPanelCandidate(row, uuid(20), image, now);
  eq([ok?.panels.length, ok?.model, ok?.readerWarnings], [2, 'gpt-test', ['w']]);
  const rejected = (patch: Partial<PanelCandidateRow>, importId = uuid(20)) => acceptPanelCandidate({ ...row, ...patch }, importId, image, now) === null;
  eq(rejected({}, uuid(99)), true, 'annen import');
  eq(rejected({ image_id: uuid(22) }), true, 'annet bilde');
  eq(rejected({ file_sha256: 'b'.repeat(64) }), true, 'annen fil');
  eq(rejected({ reading_schema_version: 2 }), true, 'gammel versjon');
  eq(rejected({ expires_at: '2026-06-01T11:59:59Z' }), true, 'utløpt');
  eq(rejected({ panels: [createEmptyScorecard()] }), true, 'ett panel');
  eq(rejected({ panels: [createEmptyScorecard(), { nope: 1 }] }), true, 'ugyldig panel');
});

test('duplikatsvar tolkes strengt; ukjent form gir null', () => {
  eq(parseCollectionDuplicates({ exact: [{ image_id: uuid(1), session_id: uuid(2) }, { image_id: 'x' }], possible_session_ids: [uuid(3), 7] }), {
    exact: [{ imageId: uuid(1), sessionId: uuid(2) }],
    possibleSessionIds: [uuid(3)],
  });
  eq(parseCollectionDuplicates({ exact: [{ image_id: uuid(1), session_id: null }], possible_session_ids: [] })?.exact[0].sessionId, null);
  eq(parseCollectionDuplicates({ exact: 'x', possible_session_ids: [] }), null);
  eq(parseCollectionDuplicates(null), null);
});

async function main() {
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
}
void main();
