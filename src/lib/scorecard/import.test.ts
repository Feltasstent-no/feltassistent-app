import { createEmptyScorecard, createSeries, createShot } from './factory';
import { classifyScorecard, type ClassificationInput } from './program';
import { findCatalogProgram } from './program-catalog';
import { parseSegments } from './program-tables-2027';
import { SYNTHETIC_FIXTURES } from './synthetic-fixtures';
import { detectImageSignature } from './image-file';
import { buildFinalizePayload, resultIdentity, type FinalizePayload, type ImportOptions } from './import-payload';
import { dateSuggestion } from './import-metadata';
import {
  fingerprintOf,
  findDuplicates,
  importErrorMessage,
  parseDuplicateCheck,
  runOriginalCleanup,
  runScorecardImport,
  type ImportBackend,
  type RpcResult,
} from './import-service';
import type { LabImage, LabResult } from './lab-session';
import type { ScorecardResult, ScorecardSeries, SeriesKind } from './types';

/*
 * Import tests without network: the payload builder, and the import flow against an in-memory
 * stand-in for the database functions and storage. Live RLS and function checks are run separately
 * against DEV and are not claimed here.
 */

type TestCase = { name: string; run: () => void | Promise<void> };
const cases: TestCase[] = [];
const test = (name: string, run: TestCase['run']) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

function shotsFor(count: number, sum: number, inner: number): string[] {
  const points = Array.from({ length: count }, () => 10);
  let deficit = count * 10 - sum;
  for (let i = count - 1; deficit > 0; i = i === 0 ? count - 1 : i - 1) {
    points[i] -= 1;
    deficit -= 1;
  }
  let left = inner;
  return points.map((p) => {
    if (p === 10 && left > 0) {
      left -= 1;
      return '*.5';
    }
    return p === 10 ? 'X.2' : `${p}.5`;
  });
}

function series(label: string, kind: SeriesKind, count: number, sum: number, inner: number, positionText?: string): ScorecardSeries {
  return {
    ...createSeries(kind, label),
    expectedShotCount: count,
    reportedSum: kind === 'sighter' ? null : sum,
    reportedInnerTens: kind === 'sighter' ? null : inner,
    ...(positionText ? { positionText } : {}),
    shots: shotsFor(count, sum, inner).map((n) => createShot(n)),
  };
}

function scorecard(list: ScorecardSeries[], total: number | null, inner: number | null): ScorecardResult {
  const base = createEmptyScorecard();
  return { ...base, vendor: 'megalink', metadata: { ...base.metadata, date: '2026-10-12', shooterName: 'Test Skytter', eventName: 'Haustminiatyr' }, series: list, reportedTotal: total, reportedInnerTens: inner };
}

function orskog(): ScorecardResult {
  return scorecard(
    [
      series('Prøveskudd', 'sighter', 3, 29, 1),
      series('Liggende', 'counting', 5, 49, 0, 'Liggende'),
      series('Kne', 'counting', 5, 50, 2, 'Kne'),
      series('Liggende', 'counting', 5, 50, 4, 'Liggende'),
      series('6K+4L', 'counting', 10, 96, 3, '6K+4L'),
      series('Omgang', 'counting', 10, 99, 6, 'Liggende'),
      series('Ola Five', 'counting', 5, 50, 2, 'Liggende'),
    ],
    394,
    17,
  );
}

const OPTIONS: ImportOptions = { sessionType: 'training', title: 'Haustminiatyr', sessionDate: '2026-10-12', weaponId: null, notes: null };
const alt1kl2 = (rest: Partial<ClassificationInput> = {}): ClassificationInput => ({ programId: '15m-alt1@2027', classKey: 'klasse_2', overrides: {}, ...rest });
const orskogClass = (card: ScorecardResult) => alt1kl2({ extras: ['ola-five'], overrides: { [card.series[6].id]: { role: 'extra', extraName: 'Ola Five' } } });

function build(card: ScorecardResult, classification: ClassificationInput, options: Partial<ImportOptions> = {}) {
  const classified = classifyScorecard(card, classification);
  return buildFinalizePayload(card, classified, classification, { ...OPTIONS, ...options }, 'f'.repeat(64));
}

function must(r: ReturnType<typeof build>) {
  if (!r.ok) throw new Error(`bygging feilet: ${r.errors.join(' | ')}`);
  return r;
}

const fixture = (key: string) => SYNTHETIC_FIXTURES.find((f) => f.key === key)!.build();

/* ---------- payload ---------- */

test('Ørskog: 344/15 på 35 tellende, Ola Five og prøveskudd utenfor', () => {
  const card = orskog();
  const r = must(build(card, orskogClass(card)));
  eq(r.payload.totals, { main_score: 344, main_inner: 15, main_shots: 35 }, 'totaler');
  eq(r.payload.series.map((s) => s.role), ['sighter', 'program', 'program', 'program', 'program', 'omgang', 'extra'], 'roller');
  eq([r.counts.sighters, r.counts.extra, r.counts.unclassified, r.counts.total], [3, 5, null, 43], 'antall');
  const ola = r.payload.series[6];
  eq([ola.score, ola.inner_hits, ola.program_series_ref], [50, 2, 'ola-five'], 'Ola Five');
  eq([r.payload.series[5].score, r.payload.series[5].inner_hits], [99, 6], 'omgang');
  eq(r.payload.series.slice(1, 5).map((s) => s.score).reduce((a, b) => a + b, 0), 245, '25-skudd');
  eq(r.payload.program.snapshot.milestones.map((m) => [m.sum, m.innerTens]), [[149, 6], [96, 3], [245, 9]], 'delresultater i snapshot');
  eq([r.payload.shot_logging, r.payload.confirmed, r.payload.schema_version], ['not_requested', true, 1], 'kontrakt');
});

test('Sunnylven: 341/9, 35 tellende, 10 prøveskudd', () => {
  const r = must(build(fixture('megalink-sunnylven'), alt1kl2()));
  eq([r.payload.totals.main_score, r.payload.totals.main_inner, r.payload.totals.main_shots, r.counts.sighters], [341, 9, 35, 10]);
});

test('Hausttreffen: 343/10, manglende avstand lagres som tom, ikke gjettet', () => {
  const card = fixture('kongsberg-hausttreffen');
  const r = must(build(card, alt1kl2()));
  eq([r.payload.totals.main_score, r.payload.totals.main_inner, r.payload.totals.main_shots], [343, 10, 35]);
  eq(r.payload.session.distance_m, null, 'avstand');
  eq(r.payload.program.snapshot.distanceM, null, 'avstand i snapshot');
});

test('skuddnotasjon: *.7 innertier 10.7, X.4 er 10.4, M og 0 er bom, retning beholdes', () => {
  const card = scorecard([{ ...series('S1', 'counting', 5, 0, 0), reportedSum: 39, reportedInnerTens: 1, shots: ['*.7', 'X.4', '9.9', 'M', '*10.7'].map((n) => createShot(n)) }], null, null);
  card.series[0].shots[1] = { ...card.series[0].shots[1], direction: 'NE', directionUncertain: true };
  const r = must(build(card, { programId: 'free', overrides: {} }));
  const shots = r.payload.series[0].shots;
  eq(shots.map((s) => [s.original_notation, s.value_status, s.score, s.decimal_score, s.is_inner_ten]), [
    ['*.7', 'valid', 10, 10.7, true],
    ['X.4', 'valid', 10, 10.4, false],
    ['9.9', 'valid', 9, 9.9, false],
    ['M', 'miss', 0, null, false],
    ['*10.7', 'valid', 10, 10.7, true],
  ]);
  eq([shots[1].direction, shots[1].direction_uncertain, shots[0].direction], ['NE', true, null], 'retning');
  eq([r.payload.series[0].score, r.payload.series[0].inner_hits], [39, 2], 'sum fra skudd');
});

test('retningsusikkerhet sendes alltid som eksplisitt ja/nei, og aldri uten retning', () => {
  const card = scorecard([{ ...series('S1', 'counting', 3, 30, 0), reportedSum: 30, reportedInnerTens: 0, shots: ['X', 'X', 'X'].map((n) => createShot(n)) }], null, null);
  card.series[0].shots[0] = { ...card.series[0].shots[0], direction: 'S', directionUncertain: true };
  card.series[0].shots[1] = { ...card.series[0].shots[1], direction: null, directionUncertain: true };
  const shots = must(build(card, { programId: 'free', overrides: {} })).payload.series[0].shots;
  eq(shots.map((s) => [s.direction, s.direction_uncertain]), [['S', true], [null, false], [null, false]]);
  eq(shots.every((s) => typeof s.direction_uncertain === 'boolean'), true, 'boolsk');
});

test('serverens valideringsfeil for retning gir kontrollert melding', () => {
  for (const code of ['direction_uncertain', 'direction', 'position_source']) {
    eq(importErrorMessage(`invalid_payload: ${code}`).includes('godtok ikke'), true, code);
  }
});

test('bare seriesummer: ingen enkeltskudd lagres, summen brukes', () => {
  const agg = (label: string, n: number, sum: number, inner: number) => ({ ...series(label, 'counting', n, sum, inner), shots: [] });
  const card = scorecard([agg('S1', 5, 48, 1), agg('S2', 5, 47, 0)], 95, 1);
  const r = must(build(card, { programId: 'free', overrides: {} }));
  eq(r.payload.series.map((s) => [s.shot_count, s.score, s.inner_hits, s.shots.length]), [[5, 48, 1, 0], [5, 47, 0, 0]]);
  eq([r.counts.aggregateSeries, r.payload.totals.main_score], [2, 95]);
});

test('tom prøveserie utelates og telles som ukjent, ikke null', () => {
  const card = scorecard([{ ...createSeries('sighter', 'Prøve'), shots: [] }, series('S1', 'counting', 5, 50, 1)], 50, 1);
  const r = must(build(card, { programId: 'free', overrides: {} }));
  eq([r.payload.series.length, r.omittedSeries.length, r.counts.sighters], [1, 1, null]);
});

test('delt serie 4 (alternativ 2) lagres som to serier med felles programserie', () => {
  const program = findCatalogProgram('15m-alt2@2027')!;
  const variant = program.classVariants.find((v) => v.series && parseSegments(v.series[3].position).length > 1)!;
  const segs = parseSegments(variant.series![3].position);
  const first = variant.series!.slice(0, 3).map((s, i) => series(`S${i + 1}`, 'counting', s.shots, s.shots * 10 - 1, 0));
  const split = segs.map((seg, i) => series(`S4 del ${i + 1}`, 'counting', seg.shots, seg.shots * 10, 0, `${seg.shots}${seg.position}`));
  const card = scorecard([...first, ...split], null, null);
  const r = must(build(card, { programId: program.id, classKey: variant.classes[0], scope: 'main', overrides: {} }));
  const refs = r.payload.series.slice(3).map((s) => s.program_series_ref ?? '');
  eq(refs.every((x) => x.startsWith('Serie 4')), true, `ref ${refs.join(',')}`);
  eq(r.payload.series.length, 3 + segs.length, 'ikke slått sammen');
});

test('ukjent program: alle tellende serier lagres under fritt program', () => {
  const r = must(build(scorecard([series('A', 'counting', 10, 95, 2)], null, null), { programId: 'free', overrides: {} }));
  eq([r.payload.program.id, r.payload.series[0].role, r.payload.totals.main_score], ['free', 'program', 95]);
});

test('korreksjoner: bekreftet resultat er rettet, originalen er urørt', () => {
  const original = orskog();
  const current: ScorecardResult = { ...original, series: original.series.map((s, i) => (i === 1 ? { ...s, shots: s.shots.map((x, k) => (k === 4 ? { ...x, notation: 'X.1' } : x)) } : s)) };
  const r = must(build(current, orskogClass(current)));
  eq([r.payload.series[1].score, r.payload.totals.main_score], [50, 345], 'rettet');
  eq(original.series[1].shots[4].notation, '9.5', 'original');
});

test('manglende dato, tittel og programserie stopper lagringen', () => {
  const r = build(orskog(), alt1kl2(), { sessionDate: '', title: ' ' });
  eq(r.ok, false);
  if (!r.ok) eq([r.errors.some((e) => e.includes('Dato')), r.errors.some((e) => e.includes('Tittel'))], [true, true]);
  const onlySighter = build(scorecard([series('P', 'sighter', 3, 28, 0)], null, null), { programId: 'free', overrides: {} });
  eq(onlySighter.ok, false, 'bare prøveskudd');
});

test('ugyldig eller tomt skudd i tellende serie stopper, i prøveserie beholdes det som ugyldig', () => {
  const bad = scorecard([{ ...series('S1', 'counting', 2, 20, 0), shots: [createShot('11'), createShot('X')] }], null, null);
  eq(build(bad, { programId: 'free', overrides: {} }).ok, false, 'ugyldig');
  const empty = scorecard([{ ...series('S1', 'counting', 2, 20, 0), shots: [createShot(''), createShot('X')] }], null, null);
  eq(build(empty, { programId: 'free', overrides: {} }).ok, false, 'tomt');
  const sighter = scorecard([{ ...series('P', 'sighter', 2, 20, 0), shots: [createShot('?'), createShot('9')] }, series('S1', 'counting', 5, 50, 0)], null, null);
  const r = must(build(sighter, { programId: 'free', overrides: {} }));
  eq(r.payload.series[0].shots.map((s) => [s.value_status, s.score]), [['invalid', null], ['valid', 9]]);
});

test('resultatidentitet er stabil og skiller ulike resultater', async () => {
  const card = orskog();
  const c = orskogClass(card);
  const a = must(build(card, c)).payload.series;
  const id1 = resultIdentity(card, c, a);
  eq(id1, resultIdentity(structuredClone(card), c, structuredClone(a)), 'stabil');
  const changed = must(build(card, c, {})).payload.series.map((s, i) => (i === 1 ? { ...s, score: s.score - 1 } : s));
  eq(id1 === resultIdentity(card, c, changed), false, 'ulik');
  eq(/^[0-9a-f]{64}$/.test(await fingerprintOf(id1)), true, 'sha256');
  eq(dateSuggestion(card).value, '2026-10-12', 'dato fra kilden');
});

test('filsignatur: JPEG, PNG og WEBP gjenkjennes, annet avvises', () => {
  eq(detectImageSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  eq(detectImageSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  eq(detectImageSignature(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
  eq(detectImageSignature(new TextEncoder().encode('%PDF-1.7')), null, 'pdf');
});

/* ---------- import flow against a stand-in backend ---------- */

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const SHA = 'a'.repeat(64);

function labFor(card: ScorecardResult, sha = SHA): { image: LabImage; lab: LabResult } {
  const image: LabImage = { url: 'blob:test', file: new Blob([JPEG], { type: 'image/jpeg' }), info: { name: 'lapp.jpg', type: 'image/jpeg', sizeBytes: JPEG.length, width: 10, height: 10, sha256: sha } };
  const lab: LabResult = { key: 'ai-1', origin: 'ai', boundImageSha256: sha, original: card, current: card, usage: null, promptVersion: 'v2', readerWarnings: [], classification: orskogClass(card), crops: {} };
  return { image, lab };
}

interface FakeImport { id: string; key: string; sha: string; status: 'pending' | 'completed' | 'failed'; path: string; session: string | null; original: unknown }

function fakeBackend(opts: { failUpload?: number; failFinalize?: number } = {}) {
  const imports: FakeImport[] = [];
  const files = new Set<string>();
  const sessions: FinalizePayload[] = [];
  const calls: string[] = [];
  let uploadFailures = opts.failUpload ?? 0;
  let finalizeFailures = opts.failFinalize ?? 0;
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const ok = (data: unknown): RpcResult => ({ data, error: null });
  const err = (message: string): RpcResult => ({ data: null, error: { message } });

  const backend: ImportBackend = {
    async rpc(fn, args) {
      calls.push(fn);
      await Promise.resolve();
      if (fn === 'scorecard_import_find_duplicates') {
        const done = imports.find((i) => i.status === 'completed' && i.sha === args.p_file_sha256);
        return ok({ exact_session_id: done?.session ?? null, possible_session_ids: [] });
      }
      if (fn === 'scorecard_import_begin') {
        const existing = imports.find((i) => i.key === args.p_idempotency_key);
        if (existing) {
          if (existing.sha !== args.p_file_sha256) return err('idempotency_conflict');
          if (existing.status === 'failed') existing.status = 'pending';
          return ok({ import_id: existing.id, status: existing.status, storage_path: existing.path, training_session_id: existing.session });
        }
        const dup = imports.find((i) => i.status === 'completed' && i.sha === args.p_file_sha256);
        if (dup) return ok({ status: 'duplicate_file', training_session_id: dup.session });
        const id = uuid(imports.length + 1);
        const row: FakeImport = { id, key: String(args.p_idempotency_key), sha: String(args.p_file_sha256), status: 'pending', path: `user/${id}/original.jpg`, session: null, original: args.p_original_reading };
        imports.push(row);
        return ok({ import_id: id, status: 'pending', storage_path: row.path, training_session_id: null });
      }
      const row = imports.find((i) => i.id === args.p_import_id);
      if (!row) return err('import_not_found');
      if (fn === 'scorecard_import_mark_failed') {
        if (row.status === 'pending') row.status = 'failed';
        return ok({ status: row.status });
      }
      if (fn === 'scorecard_import_finalize') {
        if (row.status === 'completed') return ok({ status: 'completed', training_session_id: row.session });
        if (row.status !== 'pending') return err('import_not_pending');
        if (!files.has(row.path)) return err('file_missing');
        if (finalizeFailures > 0) {
          finalizeFailures -= 1;
          return err('canceling statement due to statement timeout');
        }
        const p = args.p_payload as FinalizePayload;
        if (p.confirmed !== true) return err('not_confirmed');
        sessions.push(p);
        row.status = 'completed';
        row.session = uuid(1000 + sessions.length);
        return ok({ status: 'completed', training_session_id: row.session });
      }
      return err('unknown');
    },
    async upload(path) {
      calls.push('upload');
      await Promise.resolve();
      if (uploadFailures > 0) {
        uploadFailures -= 1;
        return { error: { message: 'network error' } };
      }
      if (files.has(path)) return { error: { message: 'The resource already exists', statusCode: '409' } };
      files.add(path);
      return { error: null };
    },
    async remove(paths) {
      calls.push('remove');
      paths.forEach((p) => files.delete(p));
      return { error: null };
    },
  };
  return { backend, imports, files, sessions, calls };
}

function request(card = orskog(), key = 'k-1', sha = SHA) {
  const { image, lab } = labFor(card, sha);
  const payload = must(build(card, lab.classification)).payload;
  return { image, lab, payload, idempotencyKey: key };
}

test('import: trening lagres med original lesing, fil og én økt', async () => {
  const f = fakeBackend();
  const r = await runScorecardImport(f.backend, request());
  eq([r.ok, f.sessions.length, f.files.size, f.imports[0].status], [true, 1, 1, 'completed']);
  eq(f.calls, ['scorecard_import_begin', 'upload', 'scorecard_import_finalize'], 'rekkefølge');
  eq(f.imports[0].original !== null, true, 'original lesing sendt');
});

test('import: banestevne sendes som range_match', async () => {
  const f = fakeBackend();
  const req = request();
  const payload = must(build(orskog(), req.lab.classification, { sessionType: 'range_match' })).payload;
  await runScorecardImport(f.backend, { ...req, payload });
  eq(f.sessions[0].session.session_type, 'range_match');
});

test('import: databasefeil gir ingen økt, importen merkes feilet, og nytt forsøk lykkes', async () => {
  const f = fakeBackend({ failFinalize: 1 });
  const req = request();
  const first = await runScorecardImport(f.backend, req);
  eq([first.ok, f.sessions.length, f.imports[0].status], [false, 0, 'failed'], 'første');
  const second = await runScorecardImport(f.backend, req);
  eq([second.ok, f.sessions.length, f.imports.length], [true, 1, 1], 'retry');
});

test('import: lagringsfeil stopper før økten, nytt forsøk laster opp og fullfører', async () => {
  const f = fakeBackend({ failUpload: 1 });
  const req = request();
  const first = await runScorecardImport(f.backend, req);
  eq([first.ok, f.calls.includes('scorecard_import_finalize'), f.imports[0].status], [false, false, 'failed']);
  const second = await runScorecardImport(f.backend, req);
  eq([second.ok, f.sessions.length], [true, 1]);
});

test('import: allerede opplastet fil ved nytt forsøk godtas uten å overskrive', async () => {
  const f = fakeBackend({ failFinalize: 1 });
  const req = request();
  await runScorecardImport(f.backend, req);
  const r = await runScorecardImport(f.backend, req);
  eq([r.ok, f.files.size, f.sessions.length], [true, 1, 1]);
});

test('import: dobbeltklikk og gjentatt forespørsel gir én økt', async () => {
  const f = fakeBackend();
  const req = request();
  const [a, b] = await Promise.all([runScorecardImport(f.backend, req), runScorecardImport(f.backend, req)]);
  const again = await runScorecardImport(f.backend, req);
  eq([a.ok, b.ok, again.ok, f.sessions.length, f.imports.length], [true, true, true, 1, 1]);
  if (a.ok && b.ok && again.ok) eq([a.sessionId === b.sessionId, b.sessionId === again.sessionId, again.alreadyImported], [true, true, true]);
});

test('import: samme fil med ny nøkkel avvises som eksakt duplikat', async () => {
  const f = fakeBackend();
  const first = await runScorecardImport(f.backend, request());
  const dup = await runScorecardImport(f.backend, request(orskog(), 'k-2'));
  eq([dup.ok, f.sessions.length], [false, 1]);
  if (!dup.ok && first.ok) eq(dup.duplicateSessionId, first.sessionId, 'viser eksisterende økt');
  const check = await findDuplicates(f.backend, SHA, 'x');
  eq(check?.exactSessionId === (first.ok ? first.sessionId : ''), true, 'eksakt duplikat funnet');
});

test('mulige duplikater: svaret tolkes defensivt', () => {
  eq(parseDuplicateCheck({ exact_session_id: null, possible_session_ids: ['00000000-0000-4000-8000-000000000001', 'x', 3] }), { exactSessionId: null, possibleSessionIds: ['00000000-0000-4000-8000-000000000001'] });
  eq(parseDuplicateCheck('nei'), null);
});

test('import: falsk filtype og bilde som ikke hører til resultatet stoppes før serveren', async () => {
  const f = fakeBackend();
  const req = request();
  const png = { ...req.image, file: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]) };
  eq((await runScorecardImport(f.backend, { ...req, image: png })).ok, false, 'signatur');
  eq((await runScorecardImport(f.backend, { ...req, lab: { ...req.lab, boundImageSha256: 'b'.repeat(64) } })).ok, false, 'bundet bilde');
  eq(f.calls.length, 0, 'ingen serverkall');
});

test('feilmeldinger fra serveren oversettes uten tekniske detaljer', () => {
  eq(importErrorMessage('not_allowed'), 'Du har ikke tilgang til import av gravlapp.');
  eq(importErrorMessage('feature_disabled'), 'AI-Resultatimport er slått av akkurat nå.');
  eq(importErrorMessage('invalid_payload: totals_mismatch'), 'Summene stemmer ikke med skuddene. Kontroller seriene.');
  eq(importErrorMessage('duplicate key value violates unique constraint "scorecard_imports_user_sha_completed"'), 'Denne gravlappen er allerede importert.');
  eq(importErrorMessage('xyz').includes('Ingenting ble lagret'), true);
});

test('skudd- og ammunisjonslogging kan ikke utløses av importen', () => {
  const r = must(build(orskog(), orskogClass(orskog())));
  eq(r.payload.shot_logging, 'not_requested');
  eq(Object.keys(r.payload.session).some((k) => /ammo|barrel|shots_fired/.test(k)), false, 'ingen ammo-felt');
});

/* ---------- original cleanup against a stand-in with the server's rules ---------- */

interface FakeJob { id: string; path: string; owner: string; status: 'pending' | 'done' | 'cancelled' | 'failed'; attempts: number; lastError: string | null }

function cleanupBackend(opts: { me?: string; removeFails?: number; validPaths?: string[] } = {}) {
  const me = opts.me ?? 'u1';
  const files = new Set<string>();
  const jobs: FakeJob[] = [];
  const valid = new Set(opts.validPaths ?? []);
  let removeFails = opts.removeFails ?? 0;
  const backend: ImportBackend = {
    async rpc(fn, args) {
      if (fn === 'scorecard_cleanup_claim') {
        jobs.filter((j) => j.owner === me && j.status === 'pending' && valid.has(j.path)).forEach((j) => (j.status = 'cancelled'));
        const picked = jobs.filter((j) => j.owner === me && j.status === 'pending' && j.attempts < 5);
        picked.forEach((j) => (j.attempts += 1));
        return { data: picked.map((j) => ({ id: j.id, storage_path: j.path })), error: null };
      }
      if (fn === 'scorecard_cleanup_complete') {
        const job = jobs.find((j) => j.id === args.p_job_id && j.owner === me);
        if (!job) return { data: null, error: { message: 'job_not_found' } };
        if (job.status !== 'pending') return { data: job.status, error: null };
        if (args.p_error == null && !files.has(job.path)) {
          job.status = 'done';
          return { data: 'done', error: null };
        }
        job.lastError = String(args.p_error ?? 'object_still_present');
        if (job.attempts >= 5) job.status = 'failed';
        return { data: job.status, error: null };
      }
      return { data: null, error: { message: 'unknown' } };
    },
    async upload() {
      return { error: null };
    },
    async remove(paths) {
      if (removeFails > 0) {
        removeFails -= 1;
        return { error: { message: 'network error' } };
      }
      paths.filter((p) => p.startsWith(`${me}/`)).forEach((p) => files.delete(p));
      return { error: null };
    },
  };
  const add = (id: string, owner: string) => {
    const path = `${owner}/${id}/original.jpg`;
    files.add(path);
    jobs.push({ id, path, owner, status: 'pending', attempts: 0, lastError: null });
    return path;
  };
  return { backend, files, jobs, add };
}

test('opprydding: slettet økt fjerner egen original og merkes ferdig', async () => {
  const f = cleanupBackend();
  const path = f.add('j1', 'u1');
  eq(await runOriginalCleanup(f.backend), { claimed: 1, done: 1, failed: 0 });
  eq([f.files.has(path), f.jobs[0].status], [false, 'done']);
});

test('opprydding: gjentatt kjøring er idempotent', async () => {
  const f = cleanupBackend();
  f.add('j1', 'u1');
  await runOriginalCleanup(f.backend);
  eq(await runOriginalCleanup(f.backend), { claimed: 0, done: 0, failed: 0 });
  eq((await f.backend.rpc('scorecard_cleanup_complete', { p_job_id: 'j1', p_error: null })).data, 'done', 'complete igjen');
});

test('opprydding: lagringsfeil gir sporbar feil og lykkes ved nytt forsøk', async () => {
  const f = cleanupBackend({ removeFails: 1 });
  const path = f.add('j1', 'u1');
  eq(await runOriginalCleanup(f.backend), { claimed: 1, done: 0, failed: 1 });
  eq([f.files.has(path), f.jobs[0].status, f.jobs[0].lastError], [true, 'pending', 'network error']);
  eq(await runOriginalCleanup(f.backend), { claimed: 1, done: 1, failed: 0 });
});

test('opprydding: fil som tilhører gyldig import røres ikke', async () => {
  const f = cleanupBackend({ validPaths: ['u1/j1/original.jpg'] });
  const path = f.add('j1', 'u1');
  eq(await runOriginalCleanup(f.backend), { claimed: 0, done: 0, failed: 0 });
  eq([f.files.has(path), f.jobs[0].status], [true, 'cancelled']);
});

test('opprydding: andres filer og jobber er utilgjengelige', async () => {
  const f = cleanupBackend();
  const other = f.add('j2', 'u2');
  eq(await runOriginalCleanup(f.backend), { claimed: 0, done: 0, failed: 0 });
  eq((await f.backend.rpc('scorecard_cleanup_complete', { p_job_id: 'j2', p_error: null })).error?.message, 'job_not_found');
  eq(f.files.has(other), true, 'urørt');
});

test('opprydding: serverfeil ved henting gir ingen sletting', async () => {
  const f = cleanupBackend();
  f.add('j1', 'u1');
  const broken: ImportBackend = { ...f.backend, rpc: async () => ({ data: null, error: { message: 'down' } }) };
  eq(await runOriginalCleanup(broken), { claimed: 0, done: 0, failed: 0 });
  eq(f.files.size, 1);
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
