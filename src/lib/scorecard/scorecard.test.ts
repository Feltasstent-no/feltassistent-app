import { parseShotNotation } from './notation';
import { validateScorecard } from './validation';
import { SYNTHETIC_FIXTURES } from './synthetic-fixtures';
import { addShot, changedShotIds, removeShot, updateSeries, updateShot } from './editing';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { normalizeAiResponse, parseAnalyzeEnvelope } from './ai-contract';
import { resolveLabAccess } from './access';
import { checkImageFile, checkImageForAi, type ImageFileInfo } from './image-file';
import { initialLabSession, labReducer, wouldDiscardEdits, type LabImage, type LabSession } from './lab-session';
import type { ScorecardResult } from './types';

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

function codes(r: ScorecardResult): string[] {
  return validateScorecard(r).issues.map((i) => i.code);
}

function fixture(key: string): ScorecardResult {
  const f = SYNTHETIC_FIXTURES.find((x) => x.key === key);
  if (!f) throw new Error(`Mangler fixture ${key}`);
  return f.build();
}

function card(shotsPerSeries: string[][], reportedSums: (number | null)[], total: number | null, inner: number | null): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'megalink',
    series: shotsPerSeries.map((shots, i) => ({
      ...createSeries('counting', `Serie ${i + 1}`),
      expectedShotCount: shots.length,
      reportedSum: reportedSums[i],
      shots: shots.map((n) => createShot(n)),
    })),
    reportedTotal: total,
    reportedInnerTens: inner,
  };
}

test('innertier *.7 = 10,7 og innertier', () => {
  eq(parseShotNotation('*.7'), { ok: true, points: 10, decimal: 10.7, isInnerTen: true });
});
test('innertier *10.7 = 10,7 og innertier', () => {
  eq(parseShotNotation('*10.7'), { ok: true, points: 10, decimal: 10.7, isInnerTen: true });
});
test('vanlig tier X.4 = 10,4, ikke innertier', () => {
  eq(parseShotNotation('X.4'), { ok: true, points: 10, decimal: 10.4, isInnerTen: false });
});
test('nier 9.9 = 9,9', () => {
  eq(parseShotNotation('9.9'), { ok: true, points: 9, decimal: 9.9, isInnerTen: false });
});
test('innertier bestemmes av notasjon, ikke desimal', () => {
  eq(parseShotNotation('X.9').ok && (parseShotNotation('X.9') as { isInnerTen: boolean }).isInnerTen, false, 'X.9');
  eq(parseShotNotation('10.9').ok && (parseShotNotation('10.9') as { isInnerTen: boolean }).isInnerTen, false, '10.9');
  eq((parseShotNotation('*') as { isInnerTen: boolean }).isInnerTen, true, '*');
});
test('komma, små bokstaver og bom', () => {
  eq(parseShotNotation('x,3'), { ok: true, points: 10, decimal: 10.3, isInnerTen: false });
  eq(parseShotNotation('M'), { ok: true, points: 0, decimal: null, isInnerTen: false });
  eq(parseShotNotation('10'), { ok: true, points: 10, decimal: null, isInnerTen: false });
});
test('ugyldig notasjon avvises', () => {
  for (const bad of ['11', '*9.5', 'X9', 'abc', '9.95', '*.']) eq(parseShotNotation(bad).ok, false, bad);
  eq(parseShotNotation('  '), { ok: false, reason: 'empty' });
});

for (const f of SYNTHETIC_FIXTURES.filter((x) => x.key !== 'error-case')) {
  test(`syntetisk ${f.title}: ${f.knownTotal}/${f.knownInnerTens} og ingen feil`, () => {
    const v = validateScorecard(f.build());
    eq(v.countingTotal, f.knownTotal, 'total');
    eq(v.countingInnerTens, f.knownInnerTens, 'innertiere');
    eq(v.status, 'ok', 'status');
  });
}
test('syntetiske data er merket syntetiske', () => {
  for (const f of SYNTHETIC_FIXTURES) eq(f.build().source.kind, 'synthetic', f.key);
});

test('seriesum og total stemmer', () => {
  const v = validateScorecard(card([['*.7', 'X.4', '9.9'], ['X.1', '8.2']], [29, 18], 47, 1));
  eq([v.series[0].computedSum, v.series[1].computedSum, v.countingTotal, v.countingInnerTens], [29, 18, 47, 1]);
  eq(v.series[0].decimalSum, 31, 'desimalsum');
  eq(v.status, 'ok');
});
test('feil seriesum oppdages', () => {
  eq(codes(card([['X.1', 'X.2']], [19], 19, null)).includes('series_sum_mismatch'), true);
});
test('feil total oppdages, også mot lappens egne seriesummer', () => {
  const c = codes(card([['X.1'], ['9.0']], [10, 9], 20, null));
  eq(c.includes('total_mismatch') && c.includes('reported_series_vs_total'), true);
});
test('feil antall innertiere oppdages', () => {
  const r = card([['*.5', 'X.5']], [20], 20, 2);
  r.series[0].reportedInnerTens = 2;
  const c = codes(r);
  eq(c.includes('series_inner_mismatch') && c.includes('total_inner_mismatch'), true);
});
test('manglende skudd gir feil', () => {
  const r = card([['X.1', 'X.2', 'X.3']], [30], 30, null);
  r.series[0].expectedShotCount = 5;
  eq(codes(r).includes('series_shot_count'), true, 'antall');
  const empty = card([['X.1', '']], [20], 20, null);
  eq(codes(empty).includes('shot_empty'), true, 'tom verdi');
  eq(codes(empty).includes('series_sum_mismatch'), false, 'ingen sumfeil ved ufullstendig serie');
});
test('serier med ulikt antall skudd', () => {
  const v = validateScorecard(card([['X.0', 'X.0', 'X.0', 'X.0', 'X.0'], Array(10).fill('9.5')], [50, 90], 140, 0));
  eq([v.countingShotCount, v.countingTotal, v.status], [15, 140, 'ok']);
});
test('prøveskudd holdes utenfor tellende resultat', () => {
  const r = card([['X.1', 'X.2']], [20], 20, 0);
  r.series.unshift({ ...createSeries('sighter', 'Prøveskudd'), shots: ['*.9', '*.8', 'X.0'].map((n) => createShot(n)) });
  const v = validateScorecard(r);
  eq([v.countingTotal, v.countingInnerTens, v.countingShotCount, v.status], [20, 0, 2, 'ok']);
});
test('usikre og lavt sikre skudd markeres', () => {
  const r = card([['X.1', 'X.2']], [20], 20, null);
  r.series[0].shots[0].uncertain = true;
  r.series[0].shots[1].confidence = 0.5;
  const c = codes(r);
  eq(c.includes('shot_uncertain') && c.includes('shot_low_confidence'), true);
});
test('validering endrer aldri inndata', () => {
  const r = card([['X.1', '9.2']], [25], 99, null);
  const before = JSON.stringify(r);
  validateScorecard(r);
  eq(JSON.stringify(r), before);
});

test('redigert skudd endrer summer og markeres som endret', () => {
  const original = card([['X.1', '9.2']], [19], 19, 0);
  const sid = original.series[0].id;
  const shotId = original.series[0].shots[1].id;
  const edited = updateShot(original, sid, shotId, { notation: '*.6' });
  const v = validateScorecard(edited);
  eq([v.countingTotal, v.countingInnerTens], [20, 1]);
  eq(codes(edited).includes('series_sum_mismatch'), true, 'lappens sum står urørt');
  eq([...changedShotIds(original, edited)], [shotId]);
  eq(original.series[0].shots[1].notation, '9.2', 'original uendret');
  const fixed = updateSeries(edited, sid, { reportedSum: 20 });
  eq(validateScorecard({ ...fixed, reportedTotal: 20, reportedInnerTens: 1 }).status, 'ok');
});
test('legg til og fjern skudd', () => {
  const r = card([['X.1']], [10], 10, null);
  const sid = r.series[0].id;
  const added = addShot(r, sid);
  eq(added.series[0].shots.length, 2);
  eq(codes(added).includes('shot_empty'), true);
  eq(removeShot(added, sid, added.series[0].shots[1].id).series[0].shots.length, 1);
});
test('feiltest-fixture gir forventede feil', () => {
  const c = codes(fixture('error-case'));
  eq(c.includes('series_shot_count') && c.includes('series_sum_mismatch'), true);
});

test('AI-kontrakt: gyldig svar normaliseres uten korrigering', () => {
  const res = normalizeAiResponse(
    {
      schemaVersion: 1,
      vendor: 'kongsberg',
      metadata: { eventName: ' Test ', distanceMeters: 15, position: 'flying' },
      series: [{ label: 'S1', kind: 'counting', reportedSum: 21, shots: [{ notation: '*10.7', confidence: 0.9 }, { notation: 'X.4', direction: 'Q' }] }],
      reportedTotal: 21,
      reportedInnerTens: 1,
    },
    'test-model',
  );
  if (!res.ok) throw new Error(res.errors.join(', '));
  eq([res.result.metadata.eventName, res.result.metadata.position, res.result.series[0].shots[1].direction], ['Test', 'unknown', null]);
  eq(res.result.series[0].reportedSum, 21, 'lest sum beholdes');
  eq(codes(res.result).includes('series_sum_mismatch'), true);
  eq(res.result.source, { kind: 'ai', label: 'AI-avlesning', note: '', model: 'test-model' });
});
test('AI-kontrakt: ugyldig svar avvises', () => {
  eq(normalizeAiResponse(null, null).ok, false, 'null');
  eq(normalizeAiResponse({ schemaVersion: 3, series: [] }, null).ok, false, 'versjon');
  eq(normalizeAiResponse({ schemaVersion: 1, series: [{ kind: 'counting', shots: [{}] }] }, null).ok, false, 'skudd');
  eq(normalizeAiResponse({ schemaVersion: 1, series: [{ kind: 'x', shots: [] }] }, null).ok, false, 'type');
});

test('tilgangssperre for ikke-administrator', () => {
  eq(resolveLabAccess({ loading: true, hasUser: true, isAdmin: true }), 'loading');
  eq(resolveLabAccess({ loading: false, hasUser: true, isAdmin: false }), 'denied');
  eq(resolveLabAccess({ loading: false, hasUser: false, isAdmin: false }), 'denied');
  eq(resolveLabAccess({ loading: false, hasUser: true, isAdmin: true }), 'allowed');
});
test('filkontroll: kun JPEG/PNG/WEBP', () => {
  eq(checkImageFile({ type: 'image/jpeg', size: 1000 }).ok, true);
  eq(checkImageFile({ type: 'image/webp', size: 1000 }).ok, true);
  eq(checkImageFile({ type: 'image/gif', size: 1000 }).ok, false);
  eq(checkImageFile({ type: 'application/pdf', size: 1000 }).ok, false);
  eq(checkImageFile({ type: 'image/png', size: 0 }).ok, false);
});
test('AI-filkontroll: maks 8 MB og samme formater', () => {
  eq(checkImageForAi({ type: 'image/png', sizeBytes: 8 * 1024 * 1024 }).ok, true);
  eq(checkImageForAi({ type: 'image/png', sizeBytes: 8 * 1024 * 1024 + 1 }).ok, false);
  eq(checkImageForAi({ type: 'image/gif', sizeBytes: 1000 }).ok, false);
});

function labImage(sha: string): LabImage {
  const info: ImageFileInfo = { name: `${sha}.jpg`, type: 'image/jpeg', sizeBytes: 1000, width: 100, height: 100, sha256: sha };
  return { url: `blob:${sha}`, file: new Blob([]), info };
}
const run = (state: LabSession, ...actions: Parameters<typeof labReducer>[1][]) => actions.reduce(labReducer, state);
const usage = { model: 'm', inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 2, estimatedCostUsd: 0.001, durationMs: 10 };

test('ny gravlapp nullstiller syntetisk resultat', () => {
  const s = run(initialLabSession, { type: 'synthetic_loaded', key: 'megalink-sunnylven', result: fixture('megalink-sunnylven') }, { type: 'image_uploaded', image: labImage('a') });
  eq(s.result, null, 'resultat');
  eq(s.image?.info.sha256, 'a');
});
test('ny gravlapp nullstiller manuelt og AI-resultat fra forrige bilde', () => {
  const ai = normalizeAiResponse({ schemaVersion: 1, vendor: 'megalink', metadata: { shooterName: 'Ola' }, series: [{ label: 'S1', kind: 'counting', shots: [{ notation: '9' }] }], reportedTotal: 9, reportedInnerTens: 0 }, 'm');
  if (!ai.ok) throw new Error('ugyldig');
  const withAi = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, { type: 'ai_loaded', imageSha256: 'a', result: ai.result, usage, promptVersion: 'v1', readerWarnings: [] });
  eq(withAi.result?.origin, 'ai');
  const next = run(withAi, { type: 'image_uploaded', image: labImage('b') });
  eq(next.result, null, 'ingen arv av metadata, skudd eller summer');
  const manual = run(next, { type: 'manual_started', result: createEmptyScorecard() });
  eq(manual.result?.current.metadata.shooterName, '', 'tomt skjema arver ikke navn');
  eq(manual.result?.boundImageSha256, 'b');
});
test('syntetiske data fjerner opplastet bilde og knyttes aldri til bilde', () => {
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, { type: 'synthetic_loaded', key: 'kongsberg-hausttreffen', result: fixture('kongsberg-hausttreffen') });
  eq(s.image, null, 'bilde');
  eq([s.result?.origin, s.result?.boundImageSha256, s.result?.current.source.kind], ['synthetic', null, 'synthetic']);
});
test('AI-svar for et tidligere bilde forkastes', () => {
  const ai = normalizeAiResponse({ schemaVersion: 1, vendor: 'megalink', metadata: {}, series: [], reportedTotal: null, reportedInnerTens: null }, 'm');
  if (!ai.ok) throw new Error('ugyldig');
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('b') }, { type: 'ai_loaded', imageSha256: 'a', result: ai.result, usage, promptVersion: 'v1', readerWarnings: [] });
  eq(s.result, null);
  eq(run(initialLabSession, { type: 'ai_loaded', imageSha256: 'a', result: ai.result, usage, promptVersion: 'v1', readerWarnings: [] }).result, null, 'uten bilde');
});
test('fjerning av bilde fjerner kun resultat knyttet til bildet', () => {
  const manual = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, { type: 'manual_started', result: createEmptyScorecard() });
  eq(run(manual, { type: 'image_cleared' }).result, null, 'bundet');
  const loose = run(initialLabSession, { type: 'manual_started', result: createEmptyScorecard() }, { type: 'image_cleared' });
  eq(loose.result?.origin, 'manual', 'ubundet beholdes');
});
test('tomt skjema fungerer med og uten bilde og kan redigeres', () => {
  const s = run(initialLabSession, { type: 'manual_started', result: createEmptyScorecard() });
  eq([s.result?.origin, s.result?.boundImageSha256, s.image], ['manual', null, null]);
  const seriesId = s.result!.current.series[0].id;
  const shotId = s.result!.current.series[0].shots[0].id;
  const edited = run(s, { type: 'edited', update: (r) => updateShot(r, seriesId, shotId, { notation: '*.7' }) });
  eq(validateScorecard(edited.result!.current).series[0].computedInnerTens, 1);
  eq(s.result!.current.series[0].shots[0].notation, '', 'original uendret');
});
test('bekreftelse kreves kun når endringer ville gått tapt', () => {
  const s = run(initialLabSession, { type: 'manual_started', result: createEmptyScorecard() });
  eq(wouldDiscardEdits(s, { type: 'image_uploaded', image: labImage('a') }), false, 'uendret');
  const edited = run(s, { type: 'edited', update: (r) => ({ ...r, reportedTotal: 10 }) });
  eq(wouldDiscardEdits(edited, { type: 'image_uploaded', image: labImage('a') }), true, 'nytt bilde');
  eq(wouldDiscardEdits(edited, { type: 'synthetic_loaded', key: 'k', result: fixture('megalink-orskog') }), true, 'testsett');
  eq(wouldDiscardEdits(edited, { type: 'image_cleared' }), false, 'ubundet resultat beholdes');
});
test('serversvar: suksess, feil og manglende forbruk', () => {
  const ok = parseAnalyzeEnvelope({ result: { schemaVersion: 1, vendor: 'kongsberg', metadata: {}, series: [], reportedTotal: null, reportedInnerTens: null }, usage });
  if (!ok.ok) throw new Error(ok.errors.join(', '));
  eq([ok.usage.estimatedCostUsd, ok.result.source.model], [0.001, 'm']);
  const err = parseAnalyzeEnvelope({ error: 'Modellen er ikke godkjent', usage: null });
  eq([err.ok, err.ok ? null : err.errors[0]], [false, 'Modellen er ikke godkjent']);
  eq(parseAnalyzeEnvelope({ result: {} }).ok, false, 'uten forbruk');
  eq(parseAnalyzeEnvelope('tekst').ok, false, 'ikke objekt');
});

export function runScorecardTests(): { passed: number; failed: number; lines: string[] } {
  const lines: string[] = [];
  let passed = 0;
  let failed = 0;
  for (const c of cases) {
    try {
      c.run();
      passed += 1;
      lines.push(`[PASS] ${c.name}`);
    } catch (e) {
      failed += 1;
      lines.push(`[FAIL] ${c.name}: ${(e as Error).message}`);
    }
  }
  lines.push(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
  return { passed, failed, lines };
}

if (typeof window === 'undefined') {
  const { failed, lines } = runScorecardTests();
  console.log(lines.join('\n'));
  if (failed > 0) throw new Error(`${failed} scorecard-tester feilet`);
}
