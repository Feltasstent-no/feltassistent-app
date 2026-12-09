import { createEmptyScorecard, createSeries, createShot } from './factory';
import { normalizeAiResponse, parseAnalyzeEnvelope } from './ai-contract';
import { orderServerModels, parseServerStatus } from './ai-client';
import { classifyScorecard, formatSeconds, parsePosition, parseSeconds, suggestSetups, type ClassificationInput } from './program';
import { checkDates } from './read-details';
import { compareResults } from './compare';
import { SYNTHETIC_FIXTURES } from './synthetic-fixtures';
import { initialLabSession, labReducer, wouldDiscardEdits, type LabImage, type LabSession } from './lab-session';
import type { ScorecardResult, ScorecardSeries, SeriesKind } from './types';

/*
 * Reference cases built by hand from the owner's confirmed readings of the real cards
 * (series sums and inner tens). Individual shots are constructed to give those values;
 * none of this is an AI reading.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

/** Shots giving exactly `sum` with `inner` inner tens, Megalink notation. */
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
  return { ...createEmptyScorecard(), vendor: 'megalink', series: list, reportedTotal: total, reportedInnerTens: inner };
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
      series('Liggende', 'counting', 5, 50, 2, 'Liggende'),
    ],
    394,
    17,
  );
}

const sumOf = (s: { sum: number; innerTens: number }) => [s.sum, s.innerTens];
/* p35 is the historical 2026 id "15m-35"; kept on purpose to prove old references still resolve unchanged. */
const p35 = (overrides: ClassificationInput['overrides'] = {}): ClassificationInput => ({ programId: '15m-35', overrides });
const alt1kl2 = (rest: Partial<ClassificationInput> = {}): ClassificationInput => ({ programId: '15m-alt1@2027', classKey: 'klasse_2', overrides: {}, ...rest });
const KL2 = [{ class_key: 'klasse_2', class_name: 'Klasse 2' }];

test('Ørskog: 15/25/35, omgang, Ola Five separat og akkumulert', () => {
  const card = orskog();
  const olaId = card.series[6].id;
  const c = classifyScorecard(card, p35({ [olaId]: { role: 'extra', extraName: 'Ola Five' } }));
  eq(c.milestones.map((m) => [m.label, ...sumOf(m), m.complete]), [['15-skudd', 149, 6, true], ['25-skudd', 245, 9, true]]);
  eq([c.main.label, ...sumOf(c.main), c.main.complete], ['35-skudd', 344, 15, true], 'hovedresultat');
  eq([...sumOf(c.omgang!), c.series[5].fixedTimeSeconds, c.series[5].timeSource], [99, 6, 75, 'program'], 'omgang');
  eq(c.extras.map((e) => [e.name, ...sumOf(e)]), [['Ola Five', 50, 2]], 'Ola Five');
  eq([...sumOf(c.card.computed), c.card.totalMatches, c.card.innerMatches], [394, 17, true, true], 'akkumulert');
  eq(c.issues, [], 'ingen avvik');
});
test('prøveskudd holdes utenfor alle resultater', () => {
  const c = classifyScorecard(orskog(), p35());
  eq([c.sighters.shots, c.sighters.sum], [3, 29]);
  eq(c.main.seriesIds.includes(c.sighters.seriesIds[0]), false, 'hoved');
  eq(c.card.computed.seriesIds.includes(c.sighters.seriesIds[0]), false, 'akkumulert');
});
test('ekstra 5-skuddserie antas ikke å være Ola Five', () => {
  const c = classifyScorecard(orskog(), p35());
  eq([c.series[6].role, c.series[6].uncertain, c.extras.length], ['unclassified', true, 0]);
  eq(c.issues.some((i) => i.includes('ikke klassifisert')), true);
  eq(sumOf(c.card.computed), [394, 17], 'akkumulert uavhengig av klassifisering');
});
test('andre egendefinerte tilleggskonkurranser grupperes på navn', () => {
  const card = orskog();
  const c = classifyScorecard(card, p35({
    [card.series[6].id]: { role: 'extra', extraName: 'Klubbmester', fixedTimeSeconds: 60 },
  }));
  eq(c.extras.map((e) => [e.name, ...sumOf(e), e.fixedTimeSeconds]), [['Klubbmester', 50, 2, 60]]);
  eq(c.series[6].timeSource, 'manual');
  const unnamed = classifyScorecard(card, p35({ [card.series[6].id]: { role: 'extra' } }));
  eq(unnamed.series[6].notes.includes('Tilleggskonkurransen mangler navn.'), true);
});
test('omklassifisering endrer aldri avleste verdier', () => {
  const card = orskog();
  const before = JSON.stringify(card);
  classifyScorecard(card, p35({ [card.series[1].id]: { role: 'unclassified' }, [card.series[6].id]: { role: 'extra', extraName: 'X' } }));
  eq(JSON.stringify(card), before);
});
test('25-skuddsprogram: 15-skudd og 25-skudd uten omgang', () => {
  const card = orskog();
  const c = classifyScorecard({ ...card, series: card.series.slice(0, 5) }, { programId: '15m-25', overrides: {} });
  eq([c.milestones.map(sumOf), sumOf(c.main), c.omgang], [[[149, 6]], [245, 9], null]);
});
test('omgang foreslås av rekkefølge og antall når den ikke er navngitt', () => {
  const card = orskog();
  const renamed = { ...card, series: card.series.map((s, i) => (i === 5 ? { ...s, label: 'Liggende' } : s)) };
  const c = classifyScorecard(renamed, p35());
  eq([c.series[5].role, c.series[5].uncertain], ['omgang', true]);
});
test('trening tvinges ikke inn i et program', () => {
  const c = classifyScorecard(orskog(), { programId: 'free', overrides: {} });
  eq([c.milestones.length, c.omgang, sumOf(c.main), c.unclassified.seriesIds.length], [0, null, [394, 17], 0]);
});
test('uklassifiserte serier og ufullstendig program gir avvik', () => {
  const card = orskog();
  const c = classifyScorecard(card, p35({ [card.series[2].id]: { role: 'unclassified' } }));
  eq(c.milestones[0].complete, false, '15-skudd');
  eq(c.main.complete, false, 'hoved');
  eq(c.unclassified.seriesIds.includes(card.series[2].id), true);
});
test('kombinerte stillinger beholder original notasjon', () => {
  eq(parsePosition('6K+4L'), { notation: '6K+4L', parts: [{ position: 'kneeling', shots: 6 }, { position: 'prone', shots: 4 }] });
  eq(parsePosition('Liggende')?.parts, [{ position: 'prone', shots: null }]);
  eq(parsePosition('Kne')?.parts[0].position, 'kneeling');
  eq(parsePosition('Serie 1'), null);
  const card = orskog();
  const c = classifyScorecard(card, p35({ [card.series[1].id]: { positionNotation: '3K+3L' } }));
  eq([c.series[1].positionSource, c.series[1].notes.some((n) => n.includes('3K+3L gir 6 skudd'))], ['user', true]);
  eq(c.series[4].position?.notation, '6K+4L', 'fra lappen');
});
test('skytid: lagres i sekunder, vises som m:ss, kilde skilles', () => {
  eq([formatSeconds(75), parseSeconds('1:15'), parseSeconds('75'), parseSeconds('75s'), parseSeconds('1:75')], ['1:15', 75, 75, 75, null]);
  const card = orskog();
  const omgangId = card.series[5].id;
  const manual = classifyScorecard(card, p35({ [omgangId]: { fixedTimeSeconds: 90, actualTimeSeconds: 70 } }));
  eq([manual.series[5].fixedTimeSeconds, manual.series[5].timeSource, manual.series[5].actualTimeSeconds], [90, 'manual', 70]);
  const cleared = classifyScorecard(card, p35({ [omgangId]: { fixedTimeSeconds: null } }));
  eq([cleared.series[5].fixedTimeSeconds, cleared.series[5].timeSource], [null, null]);
  eq(classifyScorecard(card, p35()).series[1].fixedTimeSeconds, null, 'ingen tid uten kilde');
});
test('Kongsberg Hausttreffen og Megalink Sunnylven: 343/10 og 341/9', () => {
  const haust = SYNTHETIC_FIXTURES.find((f) => f.key === 'kongsberg-hausttreffen')!.build();
  const sunny = SYNTHETIC_FIXTURES.find((f) => f.key === 'megalink-sunnylven')!.build();
  eq([haust.source.kind, sunny.source.kind], ['synthetic', 'synthetic'], 'merket syntetisk');
  // Korrigert (P2-A.3): forslaget er nå en liste over 2027-oppsett, ikke én id. Forventet 15m-35 -> 15m-alt1@2027 kl. 2.
  const hs = suggestSetups(haust, KL2);
  eq([hs[0].programId, hs[0].scope, hs[0].classKey, hs.length > 1], ['15m-alt1@2027', 'complete', 'klasse_2', true], 'forslag');
  eq(hs[0].missing.includes('distance'), true, 'avstand flagget som manglende, ikke som avvik');
  eq(hs[0].warnings.some((w) => /avstand/i.test(w)), false, 'ingen avstandsadvarsel blant avvik');
  const h = classifyScorecard(haust, { programId: hs[0].programId, classKey: hs[0].classKey, scope: hs[0].scope, overrides: {} });
  const counting = h.series.filter((s) => s.role === 'program' || s.role === 'omgang').length;
  eq([sumOf(h.main), h.main.label, h.card.totalMatches, h.card.innerMatches, counting, h.main.shots], [[343, 10], '35-skudd', true, true, 5, 35], 'hausttreffen');
  eq([h.missingMetadata.includes('Avstand'), h.missingMetadata.includes('Stilling')], [true, true], 'avstand og stilling flagget');
  // Korrigert (P2-A.3): Sunnylven klassifiseres mot 2027 alt. 1 klasse 2 i stedet for 2026-utgaven.
  const s = classifyScorecard(sunny, alt1kl2());
  // Korrigert (P2-A.3 sluttkontroll): Sunnylven har 10 separate prøveskudd, ikke 2.
  eq([sumOf(s.main), sumOf(s.card.computed), s.card.totalMatches, s.series[5].role, s.main.shots, s.card.computed.shots, s.sighters.shots], [[341, 9], [341, 9], true, 'omgang', 35, 35, 10], 'sunnylven');
  eq(s.main.seriesIds.includes(s.series[0].seriesId), false, 'prøveskudd utenfor');
  eq(sumOf(classifyScorecard(sunny, p35()).card.computed), [341, 9], 'historisk id gir samme lapp');
});
test('programforslag brukes aldri automatisk', () => {
  // Korrigert (P2-A.3): suggestProgramId er erstattet av suggestSetups som gir flere alternativer.
  const s = suggestSetups(orskog());
  eq([s[0].programId, s[0].extras, s.length > 1], ['15m-alt1@2027', ['ola-five'], true]);
  eq(s[0].missing.includes('class'), true, 'klasse må bekreftes');
  const short = suggestSetups(scorecard([series('S1', 'counting', 5, 50, 0)], 50, 0));
  eq(short.every((x) => x.warnings.some((w) => w.includes('fylles ikke inn'))), true, 'kort lapp er aldri sikker');
  eq(classifyScorecard(orskog(), { programId: 'free', overrides: {} }).program.id, 'free', 'ingenting brukt');
});
test('motstridende datoer flagges, utskriftstid holdes adskilt', () => {
  const details = {
    eventDate: '2024-10-12', eventNameDate: '13.10.2024', printedAt: '2024-10-11 18:02', classField: 'Klasse 2',
    relayOrLane: 'H1', targetDefinition: 'NO-DFS 15m Rifle', suggestedEventType: 'competition' as const, suggestionReason: null,
  };
  const r = checkDates(details, '');
  eq([r.eventDay, r.nameDay, r.printedDay, r.conflicts.length], ['2024-10-12', '2024-10-13', '2024-10-11', 2]);
  eq(checkDates({ ...details, eventNameDate: null, printedAt: '2024-10-12 20:00' }, '').conflicts, []);
});
test('AI-skjema v2: detaljer, stilling og pilusikkerhet skilles fra metadata', () => {
  const res = normalizeAiResponse({
    schemaVersion: 2, vendor: 'megalink',
    metadata: { shooterClass: 'Klasse 2', eventType: 'unknown' },
    details: { classField: 'Klasse 2', relayOrLane: 'H1', targetDefinition: 'NO-DFS 15m Rifle', suggestedEventType: 'competition', eventDate: 'x' },
    series: [{ label: '6K+4L', kind: 'counting', positionText: ' 6K+4L ', shots: [{ notation: '*.7', direction: 'N', directionUncertain: true }] }],
    reportedTotal: null, reportedInnerTens: null,
  }, 'm');
  if (!res.ok) throw new Error(res.errors.join(', '));
  eq([res.result.metadata.eventType, res.result.details?.suggestedEventType, res.result.details?.relayOrLane], ['unknown', 'competition', 'H1']);
  eq([res.result.series[0].positionText, res.result.series[0].shots[0].notation, res.result.series[0].shots[0].directionUncertain], ['6K+4L', '*.7', true]);
  const v1 = normalizeAiResponse({ schemaVersion: 1, details: { classField: 'x' }, series: [] }, 'm');
  eq(v1.ok && v1.result.details, null, 'v1 har ingen detaljer');
});
test('modellvalg: kun serverens allowlist, Terra først', () => {
  const p = { input: 1, cachedInput: 0.1, output: 2 };
  const status = parseServerStatus({ status: { enabled: true, hasApiKey: true, models: [
    { model: 'gpt-6.2-astra', ...p }, { model: 'gpt-6-luna', ...p }, { model: 'gpt-6.1-terra', ...p }, { model: 'bad' },
  ], promptVersions: [{ id: 'v1', label: 'v1' }, { id: 'v2', label: 'v2' }], defaultPromptVersion: 'v1' } });
  eq(status?.models.map((m) => m.model), ['gpt-6.1-terra', 'gpt-6-luna', 'gpt-6.2-astra']);
  eq([status?.defaultPromptVersion, status?.promptVersions.length], ['v1', 2]);
  eq(orderServerModels([{ model: 'z-new' }, { model: 'gpt-6.2-sol' }]).map((m) => m.model), ['gpt-6.2-sol', 'z-new']);
  const old = parseServerStatus({ status: { enabled: true, hasApiKey: true, models: [] } });
  eq([old?.promptVersions.map((v) => v.id), old?.defaultPromptVersion], [['v1'], 'v1'], 'eldre server');
});

function labImage(sha: string): LabImage {
  return { url: `blob:${sha}`, file: new Blob([]), info: { name: 'a.jpg', type: 'image/jpeg', sizeBytes: 1, width: 10, height: 10, sha256: sha } };
}
const usage = (model: string) => ({ model, inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 2, estimatedCostUsd: 0.001, durationMs: 10 });
const run = (state: LabSession, ...actions: Parameters<typeof labReducer>[1][]) => actions.reduce(labReducer, state);
const aiLoaded = (sha: string, model: string, promptVersion = 'v1') => ({
  type: 'ai_loaded' as const, imageSha256: sha, result: orskog(), usage: usage(model), promptVersion, readerWarnings: [],
});

test('sammenligning: flere analyser av samme bilde beholdes i sesjonen', () => {
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, aiLoaded('a', 'gpt-6.1-terra'), aiLoaded('a', 'gpt-6-luna', 'v2'));
  eq(s.history.map((h) => [h.key, h.usage?.model, h.promptVersion]), [['ai-1', 'gpt-6.1-terra', 'v1'], ['ai-2', 'gpt-6-luna', 'v2']]);
  eq(s.result?.key, 'ai-2', 'siste er aktiv');
  const edited = run(s, { type: 'analysis_selected', key: 'ai-1' }, { type: 'edited', update: (r) => ({ ...r, reportedTotal: 1 }) });
  eq([edited.result?.key, edited.history[0].current.reportedTotal, edited.history[0].original.reportedTotal, edited.history[1].current.reportedTotal], ['ai-1', 1, 394, 394]);
  eq(wouldDiscardEdits(edited, { type: 'analysis_selected', key: 'ai-2' }), false, 'bytte forkaster ikke');
  eq(wouldDiscardEdits(edited, aiLoaded('a', 'gpt-6.2-sol')), false, 'ny analyse forkaster ikke');
  eq(wouldDiscardEdits(edited, { type: 'image_uploaded', image: labImage('b') }), true, 'nytt bilde');
  eq(run(edited, { type: 'analysis_selected', key: 'ai-2' }).result?.current.reportedTotal, 394, 'separate korreksjoner');
});
test('bilde/resultat-kobling: ny gravlapp tømmer historikken, gammelt svar avvises', () => {
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, aiLoaded('a', 'm'), { type: 'image_uploaded', image: labImage('b') });
  eq([s.result, s.history.length], [null, 0]);
  eq(run(s, aiLoaded('a', 'm')).history.length, 0, 'svar for forrige bilde');
  eq(run(s, aiLoaded('b', 'm')).result?.boundImageSha256, 'b');
});
test('rådata og bekreftet klassifisering holdes adskilt', () => {
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, aiLoaded('a', 'm'));
  const olaId = s.result!.current.series[6].id;
  const c = run(s, { type: 'classification_changed', update: () => p35({ [olaId]: { role: 'extra', extraName: 'Ola Five' } }) });
  eq([c.result?.original === s.result?.original, c.result?.current === s.result?.current], [true, true], 'avlesning uendret');
  eq(c.history[0].classification.overrides[olaId].extraName, 'Ola Five');
  eq(wouldDiscardEdits(c, { type: 'image_uploaded', image: labImage('b') }), false, 'klassifisering er ikke en avlesningsendring');
});
test('skiveutsnitt knyttes til riktig serie og riktig analyse', () => {
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, aiLoaded('a', 'm1'), aiLoaded('a', 'm2'));
  const id = s.result!.current.series[2].id;
  const cropped = run(s, { type: 'crop_set', seriesId: id, rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.3 } });
  eq([Object.keys(cropped.result!.crops), Object.keys(cropped.history[0].crops)], [[id], []]);
  eq(Object.keys(run(cropped, { type: 'crop_set', seriesId: id, rect: null }).result!.crops), [], 'fjernet');
  eq(run(cropped, { type: 'image_uploaded', image: labImage('b') }).history.length, 0, 'nytt bilde');
});
test('serversvar bærer instruksjonsversjon', () => {
  const env = parseAnalyzeEnvelope({ result: { schemaVersion: 2, series: [] }, usage: usage('m'), promptVersion: 'v2' });
  eq(env.ok && env.promptVersion, 'v2');
  const legacy = parseAnalyzeEnvelope({ result: { schemaVersion: 1, series: [] }, usage: usage('m') });
  eq(legacy.ok && legacy.promptVersion, 'v1');
});
test('sammenligning av to avlesninger av samme lapp', () => {
  const a = orskog();
  eq(compareResults(a, a), { differingShots: 0, unmatchedSeries: 0, sumDifference: 0, innerDifference: 0 }, 'lik');
  const b: ScorecardResult = {
    ...a,
    series: a.series.map((s, i) => (i === 1 ? { ...s, shots: s.shots.map((sh, j) => (j === 0 ? { ...sh, notation: '9' } : sh)) } : s)),
  };
  const d = compareResults(b, a);
  eq(d.differingShots, 1, 'ett skudd ulikt');
  eq(d.sumDifference < 0, true, 'lavere sum');
  const shorter = { ...a, series: a.series.slice(0, -1) };
  eq(compareResults(shorter, a).unmatchedSeries, 1, 'manglende serie');
});

const box = (x: number, y: number, width: number, height: number, uncertain = false) => ({ x, y, width, height, uncertain });
function aiReading(boxes: (ReturnType<typeof box> | null | Record<string, unknown>)[]) {
  return {
    schemaVersion: 2,
    vendor: 'megalink',
    metadata: {},
    reportedTotal: null,
    reportedInnerTens: null,
    series: boxes.map((targetBox, i) => ({ label: `S${i + 1}`, kind: 'counting', shots: [{ notation: '10' }], targetBox })),
  };
}

test('skiveutsnitt fra AI: normaliserte koordinater beholdes, liten kantoverskridelse klemmes', () => {
  const r = normalizeAiResponse(aiReading([box(0.1, 0.2, 0.25, 0.15, true), box(0.8, 0.85, 0.21, 0.16)]), 'm');
  if (!r.ok) throw new Error('ugyldig');
  eq(r.result.series[0].targetRegion, { x: 0.1, y: 0.2, w: 0.25, h: 0.15, uncertain: true }, 'første');
  const second = r.result.series[1].targetRegion!;
  eq([Math.round(second.w * 100), Math.round(second.h * 100)], [20, 15], 'klemt til bildet');
  eq(r.readerWarnings, [], 'ingen advarsel');
});
test('skiveutsnitt fra AI: ugyldige områder forkastes med advarsel', () => {
  const bad = [box(-0.1, 0.1, 0.2, 0.2), box(0.5, 0.5, 0.6, 0.2), box(0.1, 0.1, 0.005, 0.2), box(0, 0, 1, 1), { x: 'a', y: 0, width: 0.1, height: 0.1 }];
  const r = normalizeAiResponse(aiReading(bad), 'm');
  if (!r.ok) throw new Error('ugyldig');
  eq(r.result.series.map((s) => s.targetRegion ?? null), [null, null, null, null, null], 'alle forkastet');
  eq(r.readerWarnings.length, 5, 'én advarsel per serie');
  eq(r.result.series.map((s) => s.shots.length), [1, 1, 1, 1, 1], 'avlesningen beholdes');
});
test('manglende skivegrafikk gir ingen gjetning', () => {
  const r = normalizeAiResponse(aiReading([null, box(0.1, 0.1, 0.2, 0.2)]), 'm');
  if (!r.ok) throw new Error('ugyldig');
  eq([r.result.series[0].targetRegion ?? null, r.readerWarnings], [null, []]);
  const v1 = normalizeAiResponse({ ...aiReading([box(0.1, 0.1, 0.2, 0.2)]), schemaVersion: 1 }, 'm');
  eq(v1.ok && 'targetRegion' in v1.result.series[0], true, 'v1-svar tolereres');
});
test('AI-utsnitt bindes til riktig serie og bilde, manuelt utsnitt overstyrer', () => {
  const r = normalizeAiResponse(aiReading([box(0.1, 0.1, 0.2, 0.2), null, box(0.5, 0.6, 0.2, 0.2, true)]), 'm');
  if (!r.ok) throw new Error('ugyldig');
  const load = (sha: string) => ({ type: 'ai_loaded' as const, imageSha256: sha, result: r.result, usage: usage('m'), promptVersion: 'v2', readerWarnings: [] });
  const [a, , c] = r.result.series.map((s) => s.id);
  const s = run(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, load('a'));
  eq(Object.keys(s.result!.crops).sort(), [a, c].sort(), 'bare serier med gyldig område');
  eq([s.result!.crops[a].source, s.result!.crops[c].uncertain], ['ai', true], 'kilde og usikkerhet');
  eq(run(s, load('annet')).result!.key, s.result!.key, 'svar for annet bilde forkastes');
  const manual = run(s, { type: 'crop_set', seriesId: a, rect: { x: 0.3, y: 0.3, w: 0.1, h: 0.1 } });
  eq(manual.result!.crops[a], { x: 0.3, y: 0.3, w: 0.1, h: 0.1, source: 'manual' }, 'manuelt overstyrer');
  eq(manual.result!.crops[c].source, 'ai', 'andre serier urørt');
  eq(Object.keys(run(manual, { type: 'crop_set', seriesId: c, rect: null }).result!.crops), [a], 'AI-utsnitt kan fjernes');
});
test('programforslag: 40 skudd uten omgang-navn gir 35-skuddsprogram med uklassifisert ekstraserie', () => {
  const card = orskog();
  const unnamed: ScorecardResult = {
    ...card,
    metadata: { ...card.metadata, program: '15m' },
    series: card.series.map((s) => (s.label === 'Omgang' ? { ...s, label: 'Liggende' } : s)),
  };
  // Korrigert (P2-A.3): forventet 15m-35 -> 15m-alt1@2027 komplett.
  const us = suggestSetups(unnamed)[0];
  eq([us.programId, us.scope], ['15m-alt1@2027', 'complete'], 'foreslår komplett alt. 1');
  const c = classifyScorecard(unnamed, p35());
  eq(c.series.map((s) => s.role), ['sighter', 'program', 'program', 'program', 'program', 'omgang', 'unclassified'], 'roller');
  eq(c.series[6].extraName ?? null, null, 'ekstraserien får ikke navn automatisk');
  const plain25 = scorecard([5, 5, 5, 10].map((n, i) => series(`S${i}`, 'counting', n, n * 10, 0)), null, null);
  // Korrigert (P2-A.3): forventet 15m-25 -> 15m-alt1@2027 med omfang hovedskyting.
  const ps = suggestSetups({ ...plain25, metadata: { ...plain25.metadata, program: '15m' } })[0];
  eq([ps.programId, ps.scope], ['15m-alt1@2027', 'main'], '25 uten omgang');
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
if (failed > 0) throw new Error(`${failed} programtester feilet`);
