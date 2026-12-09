import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DigitalTarget from '../components/DigitalTarget';
import { ZoomSwitch } from '../components/scorecard-lab/ScorecardSeriesViews';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import { updateShot } from './scorecard/editing';
import { boundImageOf, initialLabSession, labReducer, type LabImage, type LabSession } from './scorecard/lab-session';
import { classifyScorecard, overviewSections } from './scorecard/program';
import { SYNTHETIC_FIXTURES } from './scorecard/synthetic-fixtures';
import type { ScorecardResult, ScorecardSeries } from './scorecard/types';
import { validateScorecard } from './scorecard/validation';
import {
  INNER_TEN_RADIUS,
  DETAIL_ZOOM_FACTOR,
  autoUsesDetail,
  viewerStateFor,
  pinToWindow,
  MIN_ZOOM_EXTENT,
  ZOOM_MARGIN,
  buildTargetView,
  estimatedPlacements,
  ESTIMATE_NOTICE,
  initialViewerState,
  visibleExtent,
  type ShotPlacement,
  ringOuterRadius,
  scoreZone,
  selectedShot,
  viewerReducer,
  type ViewerAction,
} from './target-display';

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

const fixture = (key: string) => SYNTHETIC_FIXTURES.find((f) => f.key === key)!.build();
const counting = (r: ScorecardResult) => r.series.filter((s) => s.kind === 'counting');
const totals = (r: ScorecardResult) =>
  counting(r)
    .map((s) => buildTargetView(s.shots))
    .reduce((acc, v) => [acc[0] + v.sum, acc[1] + v.innerTens, acc[2] + v.shotCount], [0, 0, 0]);
const viewer = (...actions: ViewerAction[]) => actions.reduce(viewerReducer, initialViewerState);
const runLab = (state: LabSession, ...actions: Parameters<typeof labReducer>[1][]) => actions.reduce(labReducer, state);

function withShots(notations: string[], patch: Partial<ScorecardSeries['shots'][number]>[] = []): ScorecardSeries {
  return { ...createSeries('counting', 'Test'), shots: notations.map((n, i) => ({ ...createShot(n), ...(patch[i] ?? {}) })) };
}

function labImage(sha: string): LabImage {
  return { url: `blob:${sha}`, file: new Blob([]), info: { name: 'a.jpg', type: 'image/jpeg', sizeBytes: 1, width: 10, height: 10, sha256: sha } };
}

test('referanser: Hausttreffen 343/10, Sunnylven 341/9, Ørskog 394/17 – 35 tellende skudd', () => {
  eq(totals(fixture('kongsberg-hausttreffen')), [343, 10, 35], 'Hausttreffen');
  eq(totals(fixture('megalink-sunnylven')), [341, 9, 35], 'Sunnylven');
  eq(totals(fixture('megalink-orskog')), [394, 17, 40], 'Ørskog hele lappen');
});

test('digital visning gir nøyaktig samme seriesummer som valideringen', () => {
  for (const f of SYNTHETIC_FIXTURES) {
    const r = f.build();
    const calc = validateScorecard(r).series;
    r.series.forEach((s, i) => {
      const v = buildTargetView(s.shots);
      eq([v.sum, v.innerTens, v.shotCount, v.decimalSum], [calc[i].computedSum, calc[i].computedInnerTens, calc[i].shotCount, calc[i].decimalSum], `${f.key} ${s.label}`);
    });
  }
});

test('Ørskog: hovedresultat 344/15 og Ola Five 50/2 holdes adskilt i oversikten', () => {
  const r = fixture('megalink-orskog');
  const olaId = r.series[6].id;
  const c = classifyScorecard(r, { programId: '15m-35', overrides: { [olaId]: { role: 'extra', extraName: 'Ola Five' } } });
  eq([c.main.sum, c.main.innerTens, c.extras[0].sum, c.extras[0].innerTens], [344, 15, 50, 2]);
  const sections = overviewSections(c);
  eq(sections.map((s) => [s.key, s.items.length]), [['program', 5], ['extra', 1], ['sighter', 1]], 'seksjoner');
  const ola = buildTargetView(r.series[6].shots);
  eq([ola.sum, ola.innerTens], [50, 2], 'Ola Five-skiva');
});

test('prøveskudd: 10 prøveskudd vises i egen gruppe og påvirker ikke resultatet', () => {
  const r = fixture('megalink-sunnylven');
  const sighters = { ...r.series[0], shots: Array.from({ length: 10 }, (_, i) => createShot(i % 2 ? '9.6' : 'X.1')) };
  const card = { ...r, series: [sighters, ...r.series.slice(1)] };
  const c = classifyScorecard(card, { programId: 'free', overrides: {} });
  eq([c.main.sum, c.main.innerTens, c.sighters.shots], [341, 9, 10]);
  const groups = overviewSections(c);
  eq(groups[groups.length - 1].key, 'sighter', 'prøveskudd sist');
  eq(groups.filter((g) => g.key !== 'sighter').some((g) => g.items.some((i) => i.seriesId === sighters.id)), false, 'ikke blandet');
  eq(buildTargetView(sighters.shots).shotCount, 10, 'egen skive');
});

test('innertiere: * og *10 er innertier, X er ikke; innertier tegnes i innersonen', () => {
  const v = buildTargetView(withShots(['*.7', '*10.7', 'X.4', '10.3']).shots);
  eq(v.shots.map((s) => s.innerTen), [true, true, false, false]);
  eq([v.sum, v.innerTens], [40, 2]);
  eq(scoreZone(v.shots[0]), { inner: 0, outer: INNER_TEN_RADIUS, sector: null, directionUncertain: false }, 'innertier');
  eq(scoreZone(v.shots[2])?.outer, ringOuterRadius(10), 'tier');
});

test('siste skudd: bare siste markeres, tom serie har ikke siste skudd', () => {
  const v = buildTargetView(withShots(['9.1', '8.2', '10.0']).shots);
  eq([v.lastIndex, v.shots.map((s) => s.isLast)], [2, [false, false, true]]);
  const empty = buildTargetView([]);
  eq([empty.lastIndex, empty.decimalSum, empty.sum], [null, null, 0]);
});

test('skuddvalg: velg, neste/forrige med omløp, ny serie nullstiller valg men beholder visning', () => {
  eq(viewer({ type: 'step', delta: 1, count: 5 }).selected, 0, 'første');
  eq(viewer({ type: 'step', delta: -1, count: 5 }).selected, 4, 'bakover fra ingen');
  eq(viewer({ type: 'select', index: 4 }, { type: 'step', delta: 1, count: 5 }).selected, 0, 'omløp');
  eq(viewer({ type: 'step', delta: 1, count: 0 }).selected, null, 'tom serie');
  const s = viewer({ type: 'mode', mode: 'original' }, { type: 'select', index: 2 }, { type: 'reset_series' });
  eq([s.mode, s.selected], ['original', null]);
  const v = buildTargetView(withShots(['9.1', '8.2']).shots);
  eq(selectedShot(v, viewer({ type: 'select', index: 5 })), null, 'valg utenfor serien');
  eq(selectedShot(v, viewer({ type: 'select', index: 1 }))?.notation, '8.2');
});

test('digital/original: digital er standard, bytte beholder valgt skudd og visningsvalg', () => {
  eq(initialViewerState.mode, 'digital');
  const s = viewer({ type: 'select', index: 3 }, { type: 'toggle_numbers' }, { type: 'mode', mode: 'original' }, { type: 'mode', mode: 'digital' });
  eq([s.mode, s.selected, s.showNumbers, s.highlightLast], ['digital', 3, false, true]);
  eq(viewer({ type: 'toggle_last' }).highlightLast, false, 'siste skudd av');
});

test('manglende pil: hele poengringen markeres, ingen retning gjettes', () => {
  const v = buildTargetView(withShots(['8.4']).shots);
  eq(v.shots[0].directionStatus, 'missing');
  eq(scoreZone(v.shots[0]), { inner: ringOuterRadius(9), outer: ringOuterRadius(8), sector: null, directionUncertain: false });
});

test('usikker pil: grov 45°-sektor vises som usikker', () => {
  const v = buildTargetView(withShots(['9.2', '9.2', '9.9'], [{ direction: 'E', directionUncertain: true }, { direction: 'N' }, { direction: 'C' }]).shots);
  eq(v.shots.map((s) => s.directionStatus), ['uncertain', 'read', 'read']);
  eq(scoreZone(v.shots[0])?.sector, { start: 67.5, end: 112.5 }, 'øst');
  eq(scoreZone(v.shots[0])?.directionUncertain, true);
  eq(scoreZone(v.shots[1])?.sector, { start: -22.5, end: 22.5 }, 'nord');
  eq(scoreZone(v.shots[2])?.sector, null, 'sentrum gir hele ringen');
});

test('ingen syntetiske koordinater: visningen har bare ringradier, aldri X/Y', () => {
  for (const f of SYNTHETIC_FIXTURES) {
    for (const s of f.build().series) {
      const v = buildTargetView(s.shots);
      for (const shot of v.shots) {
        eq(['x', 'y'].some((k) => k in shot), false, 'skudd');
        const z = scoreZone(shot);
        if (z) eq(Object.keys(z), ['inner', 'outer', 'sector', 'directionUncertain'], 'sone');
      }
      eq(s.shots.every((shot) => shot.estimatedCoordinates === null), true, 'koordinater ikke beregnet');
    }
  }
});

test('ugyldige verdier og bom: ingen sone, desimalsum blir ukjent', () => {
  const v = buildTargetView(withShots(['', 'abc', 'M', '0', '9.5'], [{}, {}, {}, {}, { confidence: 0.5 }]).shots);
  eq(v.shots.map((s) => s.valid), [false, false, true, true, true]);
  eq(v.shots.map((s) => scoreZone(s) === null), [true, true, true, true, false]);
  eq([v.sum, v.decimalSum, v.shots[4].uncertain], [9, null, true], 'lav sikkerhet er usikker');
});

test('manuell korrigering oppdaterer visningen uten å endre originalavlesningen', () => {
  const s = runLab(initialLabSession, { type: 'synthetic_loaded', key: 'kongsberg-hausttreffen', result: fixture('kongsberg-hausttreffen') });
  const target = s.result!.current.series[1];
  const before = buildTargetView(target.shots);
  const edited = runLab(s, { type: 'edited', update: (r) => updateShot(r, target.id, target.shots[0].id, { notation: '7.0', direction: null }) });
  const after = buildTargetView(edited.result!.current.series[1].shots);
  eq([after.sum, after.shots[0].points, after.shots[0].directionStatus], [before.sum - (before.shots[0].points! - 7), 7, 'missing']);
  eq(edited.result!.original, s.result!.original, 'original uendret');
  eq(buildTargetView(edited.result!.original.series[1].shots), before, 'originalens visning uendret');
});

test('beregninger uendret: å bygge visninger endrer verken data eller validering', () => {
  const r = fixture('error-case');
  const snapshot = JSON.stringify(r);
  const calc = JSON.stringify(validateScorecard(r));
  r.series.forEach((s) => buildTargetView(s.shots));
  eq([JSON.stringify(r) === snapshot, JSON.stringify(validateScorecard(r)) === calc], [true, true]);
});

test('manglende utsnitt og bilde: digital visning fungerer uten bilde, utsnitt bare på riktig bilde', () => {
  const synthetic = runLab(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, { type: 'synthetic_loaded', key: 'k', result: fixture('megalink-sunnylven') });
  eq([boundImageOf(synthetic), Object.keys(synthetic.result!.crops).length], [null, 0], 'syntetisk har ikke bilde');
  eq(buildTargetView(synthetic.result!.current.series[1].shots).sum, 49, 'digital uten utsnitt');

  const empty = { ...createEmptyScorecard(), series: [withShots(['9.1'])] };
  const ai = runLab(initialLabSession, { type: 'image_uploaded', image: labImage('a') }, {
    type: 'ai_loaded', imageSha256: 'a', result: empty, usage: { model: 'm', inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 2, estimatedCostUsd: 0, durationMs: 1 }, promptVersion: 'v2', readerWarnings: [],
  });
  eq(boundImageOf(ai)?.info.sha256, 'a', 'bundet bilde');
  eq(boundImageOf({ ...ai, image: labImage('b') }), null, 'annet bilde vises ikke');
});

type Placed = Extract<ShotPlacement, { kind: 'placed' }>;
const placed = (p: ShotPlacement): Placed => {
  if (p.kind !== 'placed') throw new Error(`forventet plassert, fikk ${p.reason}`);
  return p;
};
const angleDiff = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

test('plassering: hvert skudd står i sin egen poengring, innenfor pilens 45°-sektor', () => {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
  const notes = ['9.1', '8.3', '7.7', '6.0', '5.2', '4.4', '3.9', '2.5', '1.1', '10.4', '9.6', '9.3'];
  const v = buildTargetView(withShots(notes, notes.map((_, i) => ({ direction: dirs[i % 8] }))).shots);
  estimatedPlacements(v).forEach((p, i) => {
    const s = v.shots[i];
    const z = scoreZone(s)!;
    const pl = placed(p);
    const low = s.points === 10 ? INNER_TEN_RADIUS : z.inner;
    if (!(pl.radius > low && pl.radius < z.outer)) throw new Error(`skudd ${s.number} utenfor ringen`);
    if (angleDiff(pl.angle, (z.sector!.start + z.sector!.end) / 2) !== 0) throw new Error(`skudd ${s.number} ikke i pilens retning`);
    eq(pl.basis, 'estimated');
  });
});

const xy = (p: Placed) => ({ x: p.radius * Math.sin((p.angle * Math.PI) / 180), y: p.radius * Math.cos((p.angle * Math.PI) / 180) });
const DIR_ANGLE = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 } as const;

test('plassering: alle 8 retninger gir nøyaktig pilens vinkel', () => {
  for (const [dir, angle] of Object.entries(DIR_ANGLE)) {
    const p = placed(estimatedPlacements(buildTargetView(withShots(['8.5'], [{ direction: dir as keyof typeof DIR_ANGLE }]).shots))[0]);
    eq(p.angle, angle, dir);
  }
});

test('plassering: innertiere følger pilen i alle 8 retninger og ligger i innersonen', () => {
  const dirs = Object.keys(DIR_ANGLE) as (keyof typeof DIR_ANGLE)[];
  const v = buildTargetView(withShots(dirs.map(() => '*.6'), dirs.map((d) => ({ direction: d }))).shots);
  estimatedPlacements(v).map(placed).forEach((p, i) => {
    eq(p.angle, DIR_ANGLE[dirs[i]], dirs[i]);
    near(p.radius, 0.035, `${dirs[i]} radius`);
    eq(p.radius < INNER_TEN_RADIUS, true, 'innersone');
    eq(scoreZone(v.shots[i])!.sector !== null, true, 'sektor for innertier');
  });
});

test('plassering: ulike desimaler i samme ring gir ulik avstand, høyere desimal nærmere sentrum', () => {
  const notes = ['9.0', '9.2', '9.4', '9.6', '9.8', '9.9'];
  const p = estimatedPlacements(buildTargetView(withShots(notes, notes.map(() => ({ direction: 'E' as const }))).shots)).map(placed);
  eq(p.every((x, i) => i === 0 || x.radius < p[i - 1].radius), true, 'synkende radius');
  eq(p.every((x) => x.radius > ringOuterRadius(10) && x.radius < ringOuterRadius(9) && x.angle === 90 && x.radialBasis === 'decimal'), true, 'i 9-ringen, øst');
  near(p[0].radius, 0.195, '9,0');
  near(p[5].radius, 0.105, '9,9');
});

test('plassering: lik retning og desimal gir identisk punkt, ingen kunstig spredning', () => {
  const v = buildTargetView(withShots(['9.3', '9.3', '9.3'], [{ direction: 'E' }, { direction: 'E' }, { direction: 'E' }]).shots);
  const p = estimatedPlacements(v);
  eq(p[0], p[1], '1 = 2');
  eq(p[1], p[2], '2 = 3');
});

type DrawnMarker = { number: number; selected: boolean; x: number; y: number; r: number; label: string };
const drawnMarkers = (html: string): DrawnMarker[] =>
  [...html.matchAll(/<g role="button"[^>]*aria-label="Skudd (\d+):[^"]*" aria-pressed="(true|false)"[^>]*><circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)".*?<text[^>]*>(\d+|\?|M)<\/text>/g)].map((m) => ({
    number: +m[1],
    selected: m[2] === 'true',
    x: +m[3],
    y: +m[4],
    r: +m[5],
    label: m[6],
  }));
const renderTarget = (v: ReturnType<typeof buildTargetView>, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'detail', onSelect: () => {}, ...extra }));

test('overlapp: 5 og 10 treff med identiske koordinater tegnes oppå hverandre uten antallsmerke, spredning eller krymping', () => {
  for (const count of [5, 10]) {
    const v = buildTargetView(withShots(Array(count).fill('9.3'), Array(count).fill({ direction: 'E' })).shots);
    for (const compact of [false, true]) {
      const html = renderTarget(v, { compact, highlightLast: false });
      const circles = [...html.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="#fbfaf6"/g)];
      eq(circles.length, count, `${count}/${compact ? 'liten' : 'stor'}: alle treff tegnet`);
      eq(new Set(circles.map((c) => `${c[1]},${c[2]}`)).size, 1, `${count}: én felles posisjon`);
      eq(new Set(circles.map((c) => c[3])).size, 1, `${count}: lik markørstørrelse`);
      eq(circles[0][3], compact ? '6.2' : '5.4', `${count}: vanlig størrelse`);
      eq([/×\d/.test(html), html.includes('data-overlap'), html.includes('samme sted')], [false, false, false], `${count}: ingen antallsmerker`);
    }
  }
});

test('overlapp: delvis overlappende treff beholder beregnede koordinater, nære treff skilles ikke kunstig', () => {
  const notes = ['9.3', '9.3', '9.2', '9.4', '9.3', 'X.1'];
  const v = buildTargetView(withShots(notes, ['E', 'E', 'E', 'E', 'NE', 'E'].map((d) => ({ direction: d as 'E' | 'NE' }))).shots);
  const p = estimatedPlacements(v).map(placed);
  near(Math.abs(p[2].radius - p[0].radius), 0.01, 'bare desimalforskjellen skiller');
  for (const zoom of ['detail', 'normal', 'full'] as const) {
    const base = drawnMarkers(renderTarget(v, { zoom, highlightLast: false }));
    const scale = 94 / visibleExtent(v, zoom);
    eq(base.length, 6, `${zoom}: alle treff tegnet`);
    base.forEach((m) => {
      const q = p[m.number - 1];
      const a = (q.angle * Math.PI) / 180;
      near(+(100 + q.radius * scale * Math.sin(a)).toFixed(4), +m.x.toFixed(4), `${zoom} skudd ${m.number} x`);
      near(+(100 - q.radius * scale * Math.cos(a)).toFixed(4), +m.y.toFixed(4), `${zoom} skudd ${m.number} y`);
    });
  }
});

test('navigering: alle 10 identiske treff kan velges etter tur, valgt treff tegnes fremst med synlig nummer og uendret posisjon', () => {
  const v = buildTargetView(withShots(Array(10).fill('X.4'), Array(10).fill({ direction: 'SW' })).shots);
  const before = drawnMarkers(renderTarget(v)).map(({ x, y, number }) => ({ x, y, number }));
  let state = initialViewerState;
  const visited: number[] = [];
  for (let i = 0; i < 10; i++) {
    state = viewerReducer(state, { type: 'step', delta: 1, count: v.shots.length });
    const shot = selectedShot(v, state)!;
    visited.push(shot.number);
    const drawn = drawnMarkers(renderTarget(v, { selectedIndex: state.selected }));
    const front = drawn[drawn.length - 1];
    eq([front.number, front.selected, front.label, front.r.toFixed(1)], [shot.number, true, String(shot.number), '6.6'], `skudd ${shot.number} fremst med nummer`);
    eq(drawn.filter((m) => m.selected).length, 1, 'én valgt');
    eq(drawn.map(({ x, y }) => `${x},${y}`).every((k) => k === `${before[0].x},${before[0].y}`), true, `skudd ${shot.number}: koordinater uendret`);
  }
  eq(visited, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'alle treff nås');
  eq(selectedShot(v, viewerReducer(state, { type: 'step', delta: -1, count: 10 }))!.number, 9, 'bakover');
});

test('navigering: siste skudd vises i oransje under et valgt treff, og over de øvrige', () => {
  const v = buildTargetView(withShots(['9.3', '9.3', '9.3', '9.3', '9.3'], Array(5).fill({ direction: 'E' })).shots);
  const order = (sel: number | null) => drawnMarkers(renderTarget(v, { selectedIndex: sel })).map((m) => m.number);
  eq(order(null).slice(-1), [5], 'siste skudd fremst uten valg');
  eq(order(1).slice(-2), [5, 2], 'valgt over siste');
  eq(renderTarget(v).includes('fill="#f59e0b"'), true, 'siste skudd oransje');
});

test('skivens utseende er uavhengig av app-tema: skive, ringer, ringtall og treff bruker faste farger', () => {
  const v = buildTargetView(withShots(['X.4', '9.3', '9.3', '7.1', '8.8'], [{ direction: 'N' }, { direction: 'E' }, { direction: 'E' }, { direction: 'S' }, {}]).shots);
  for (const [zoom, compact] of [['full', false], ['detail', false], ['auto', true], ['normal', true]] as const) {
    const html = renderTarget(v, { zoom, compact, selectedIndex: 1 });
    const drawn = [...html.matchAll(/<(circle|path|rect|text|line)\b[^>]*>/g)].map((m) => m[0]);
    const appLabel = (t: string) => /^<text [^>]*style="fill:var\(--text-muted\)"/.test(t) || /^<line [^>]*style="stroke:var\(--border-default\)"/.test(t);
    eq(drawn.filter((t) => !appLabel(t)).length > 10, true, `${zoom}: skiveelementer funnet`);
    eq(drawn.filter((t) => !appLabel(t) && /var\(--|class=|currentColor/.test(t)), [], `${zoom}/${compact}: ingen temaavhengige farger i skiva`);
    eq(html.includes('fill="#f3f0e7"') && html.includes('fill="#1c1f24"'), true, `${zoom}: lys skive og svart siktefelt`);
  }
});

test('plassering: manglende retning eller sentrumssymbol plasseres ikke, heller ikke tiere og innertiere', () => {
  const v = buildTargetView(withShots(['*.7', 'X.3', 'X.5', '*.7', '9.4'], [{}, {}, { direction: 'C' }, { direction: 'C' }, {}]).shots);
  eq(estimatedPlacements(v).map((p) => p.kind === 'unplaced' && p.reason), ['no_direction', 'no_direction', 'no_direction', 'no_direction', 'no_direction']);
  const html = renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'auto' }));
  eq(html.includes('Uten retning'), true, 'listes under skiva');
  eq([v.sum, v.innerTens], [49, 2], 'poeng og innertiere uendret');
});

test('plassering: manglende desimal gir midten av poengbåndet, merket som ringmidtpunkt', () => {
  const p = estimatedPlacements(buildTargetView(withShots(['9', '*', '10', '5'], [{ direction: 'W' }, { direction: 'N' }, { direction: 'S' }, { direction: 'E' }]).shots)).map(placed);
  eq(p.map((x) => x.radialBasis), ['ring_midpoint', 'ring_midpoint', 'ring_midpoint', 'ring_midpoint']);
  near(p[0].radius, 0.15, '9');
  near(p[1].radius, 0.025, 'innertier');
  near(p[2].radius, 0.075, 'tier utenfor innersonen');
  near(p[3].radius, 0.55, '5');
});

test('orientering: nord opp, øst høyre, sør ned, vest venstre i tegningen', () => {
  const marker = (dir: 'N' | 'E' | 'S' | 'W') => {
    const html = renderToStaticMarkup(createElement(DigitalTarget, { view: buildTargetView(withShots(['7.5'], [{ direction: dir }]).shots), zoom: 'full', highlightLast: false }));
    const m = html.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="5.4"/)!;
    return { x: Number(m[1]) - 100, y: Number(m[2]) - 100 };
  };
  const n = marker('N');
  const e = marker('E');
  const s = marker('S');
  const w = marker('W');
  eq([n.y < -1, Math.abs(n.x) < 1e-6], [true, true], 'nord');
  eq([e.x > 1, Math.abs(e.y) < 1e-6], [true, true], 'øst');
  eq([s.y > 1, Math.abs(s.x) < 1e-6], [true, true], 'sør');
  eq([w.x < -1, Math.abs(w.y) < 1e-6], [true, true], 'vest');
});

test('skivetyper og notasjon: Megalink, Kongsberg og heltall gir samme geometri; innertierflagget styrer sonen', () => {
  const v = buildTargetView(withShots(['*.7', '*10.7', 'X.4', '10.4', '9', '*10.1', 'X.7'], Array(7).fill({ direction: 'N' })).shots);
  const p = estimatedPlacements(v).map(placed);
  eq(p[0], p[1], 'Megalink *.7 = Kongsberg *10.7');
  eq(p[2], p[3], 'Megalink X.4 = Kongsberg 10.4');
  near(p[0].radius, 0.025, '*.7');
  near(p[2].radius, 0.055, 'X.4');
  eq([p[5].radialBasis, p[5].radius < INNER_TEN_RADIUS], ['decimal_adjusted', true], '*10.1 holdes i innersonen');
  eq([p[6].radialBasis, p[6].radius > INNER_TEN_RADIUS, p[6].radius <= ringOuterRadius(10)], ['decimal_adjusted', true, true], 'X.7 holdes utenfor innersonen');
});

test('bakoverkompatibilitet: lagrede resultater gir samme summer, alle treff i egen ring og pilretning', () => {
  for (const f of SYNTHETIC_FIXTURES) {
    for (const s of f.build().series) {
      const v = buildTargetView(s.shots);
      estimatedPlacements(v).forEach((p, i) => {
        const shot = v.shots[i];
        if (p.kind !== 'placed') return;
        const z = scoreZone(shot)!;
        if (!(p.radius >= z.inner && p.radius <= z.outer)) throw new Error(`${f.key} ${s.label} skudd ${shot.number} utenfor ringen`);
        eq(p.angle, DIR_ANGLE[shot.direction as keyof typeof DIR_ANGLE], `${f.key} ${s.label} skudd ${shot.number}`);
      });
    }
  }
  const legacy = buildTargetView([{ notation: 'X.3', direction: 'S', uncertain: false, confidence: null }]);
  eq(placed(estimatedPlacements(legacy)[0]).directionUncertain, false, 'eldre rader uten usikkerhetsfelt');
});

test('regresjon 50/3* 52,4: plassering følger lagrede piler (3 venstre, 1 høyre, 1 rett ned), ingen tvang', () => {
  const notes = ['X.3', '*.7', '*.6', 'X.3', '*.5'];
  const dirs = ['S', 'NW', 'NE', 'W', 'SW'] as const;
  const v = buildTargetView(withShots(notes, dirs.map((d) => ({ direction: d }))).shots);
  eq([v.sum, v.innerTens, v.decimalSum], [50, 3, 52.4], 'sum, innertiere og desimalsum uendret');
  const p = estimatedPlacements(v).map(placed);
  eq(p.map((x) => x.angle), [180, 315, 45, 270, 225], 'pilretning');
  [0.065, 0.025, 0.035, 0.065, 0.045].forEach((r, i) => near(p[i].radius, r, `skudd ${i + 1}`));
  const pts = p.map(xy);
  eq([pts.filter((q) => q.x < -1e-9).length, pts.filter((q) => q.x > 1e-9).length], [3, 1], 'venstre/høyre');
  eq([Math.abs(pts[0].x) < 1e-9, pts[0].y < 0], [true, true], 'skudd 1 rett ned');
  eq([1, 2, 4].every((i) => p[i].radius < INNER_TEN_RADIUS), true, 'innertiere i innersonen');
  eq(new Set(p.map((x) => `${x.radius}:${x.angle}`)).size, 5, 'ingen overlapp');
});

test('plassering: manglende eller sentrum-pil på 1–9 gjettes ikke, bom og ugyldig plasseres ikke', () => {
  const v = buildTargetView(withShots(['8.4', '9.0', 'M', 'abc', '7.2'], [{}, { direction: 'C' }, {}, {}, { direction: 'W', directionUncertain: true }]).shots);
  const p = estimatedPlacements(v);
  eq(p.slice(0, 4), [
    { kind: 'unplaced', reason: 'no_direction' },
    { kind: 'unplaced', reason: 'no_direction' },
    { kind: 'unplaced', reason: 'miss' },
    { kind: 'unplaced', reason: 'invalid' },
  ]);
  eq(placed(p[4]).directionUncertain, true, 'usikker retning merkes');
});

test('plassering: deterministisk, endrer ikke data og lagres aldri som koordinater', () => {
  for (const f of SYNTHETIC_FIXTURES) {
    const r = f.build();
    const snapshot = JSON.stringify(r);
    for (const s of r.series) {
      const v = buildTargetView(s.shots);
      eq(estimatedPlacements(v), estimatedPlacements(buildTargetView(s.shots)), `${f.key} deterministisk`);
      eq(estimatedPlacements(v).length, v.shotCount);
    }
    eq(JSON.stringify(r) === snapshot, true, `${f.key} uendret`);
    eq(r.series.every((s) => s.shots.every((shot) => shot.estimatedCoordinates === null)), true, 'ingen koordinater');
  }
});

const near = (a: number, b: number, label: string) => {
  if (Math.abs(a - b) > 1e-9) throw new Error(`${label} forventet ${b}, fikk ${a}`);
};

test('zoom: automatisk er standard, hel skive viser alltid hele skiva', () => {
  eq(initialViewerState.zoom, 'auto');
  const v = buildTargetView(withShots(['10.1', '9.4'], [{ direction: 'N' }, { direction: 'S' }]).shots);
  eq(visibleExtent(v, 'full'), 1, 'hel skive');
  eq(viewer({ type: 'zoom', zoom: 'full' }).zoom, 'full', 'bytte');
  eq(viewer({ type: 'zoom', zoom: 'full' }, { type: 'zoom', zoom: 'auto' }).zoom, 'auto', 'tilbake');
});

test('zoom: alle skudd i svarten zoomer til svarten med luft rundt', () => {
  const v = buildTargetView(withShots(['*.4', '10.2', '9.1', '7.0'], [{}, { direction: 'E' }, { direction: 'W' }, { direction: 'N' }]).shots);
  near(visibleExtent(v, 'auto'), MIN_ZOOM_EXTENT * ZOOM_MARGIN, 'svarten');
  const centre = buildTargetView(withShots(['*.9', '*10.1']).shots);
  near(visibleExtent(centre, 'auto'), 1 / DETAIL_ZOOM_FACTOR, 'bare innertiere: rett til 4,5×');
});

test('zoom: følger ytterste poengring, og hele skiva når ytterringene er brukt', () => {
  const v = buildTargetView(withShots(['9.1', '5.3'], [{ direction: 'N' }, { direction: 'SE' }]).shots);
  near(visibleExtent(v, 'auto'), ringOuterRadius(5) * ZOOM_MARGIN, 'ring 5');
  eq(visibleExtent(buildTargetView(withShots(['2.0'], [{ direction: 'W' }]).shots), 'auto'), 1, 'ring 2');
  eq(visibleExtent(buildTargetView([]), 'auto'), 1, 'tom serie');
});

test('zoom: skudd uten retning og med usikker retning teller med sin ring; bom og ugyldig ignoreres', () => {
  const missing = buildTargetView(withShots(['10.1', '6.2'], [{ direction: 'N' }, {}]).shots);
  near(visibleExtent(missing, 'auto'), ringOuterRadius(6) * ZOOM_MARGIN, 'uten retning');
  const uncertain = buildTargetView(withShots(['9.9', '4.1'], [{ direction: 'E' }, { direction: 'W', directionUncertain: true }]).shots);
  near(visibleExtent(uncertain, 'auto'), ringOuterRadius(4) * ZOOM_MARGIN, 'usikker retning');
  const withMiss = buildTargetView(withShots(['9.9', 'M', 'abc'], [{ direction: 'E' }]).shots);
  near(visibleExtent(withMiss, 'auto'), 1 / DETAIL_ZOOM_FACTOR, 'bom og ugyldig hindrer ikke 4,5×');
  const withMissEight = buildTargetView(withShots(['8.9', 'M', 'abc'], [{ direction: 'E' }]).shots);
  near(visibleExtent(withMissEight, 'auto'), MIN_ZOOM_EXTENT * ZOOM_MARGIN, 'bom og ugyldig ignoreres');
  eq(visibleExtent(buildTargetView(withShots(['M', '']).shots), 'auto'), 1, 'bare bom/ugyldig');
});

test('zoom: ingen skuddmarkering havner utenfor bildet, heller ikke målte treff', () => {
  for (const f of SYNTHETIC_FIXTURES) {
    for (const s of f.build().series) {
      const v = buildTargetView(s.shots);
      const extent = visibleExtent(v, 'auto');
      for (const p of estimatedPlacements(v)) {
        if (p.kind === 'placed' && p.radius / extent > 1 / ZOOM_MARGIN + 1e-9) throw new Error(`${f.key} ${s.label}: markør utenfor utsnittet`);
      }
    }
  }
  const v = buildTargetView(withShots(['10.0', '9.0'], [{ direction: 'N' }, { direction: 'S' }]).shots);
  const extent = visibleExtent(v, 'auto', [null, { x: 0.3, y: -0.35 }]);
  near(extent, ringOuterRadius(6) * ZOOM_MARGIN, 'målt treff utvider til ringen det ligger i');
  if (Math.hypot(0.3, -0.35) / extent > 1 / ZOOM_MARGIN) throw new Error('målt treff utenfor');
});

test('zoom: stabil for hele serien, endres ikke av valgt skudd og endrer aldri data', () => {
  const r = fixture('megalink-orskog');
  const snapshot = JSON.stringify(r);
  const calc = JSON.stringify(validateScorecard(r));
  const v = buildTargetView(r.series[1].shots);
  const before = visibleExtent(v, 'auto');
  for (let i = 0; i < v.shotCount; i++) {
    const s = viewer({ type: 'select', index: i });
    eq([visibleExtent(v, s.zoom), s.zoom], [before, 'auto'], `skudd ${i + 1}`);
  }
  eq(viewer({ type: 'zoom', zoom: 'full' }, { type: 'reset_series' }).zoom, 'full', 'zoomvalg beholdes ved ny serie');
  eq([JSON.stringify(r) === snapshot, JSON.stringify(validateScorecard(r)) === calc], [true, true], 'data og beregning uendret');
});

test('detaljzoom: fast forstørrelse av midten, mer enn automatisk, og valget beholdes mellom serier', () => {
  eq(DETAIL_ZOOM_FACTOR >= 4 && DETAIL_ZOOM_FACTOR <= 5, true, 'faktor 4–5');
  const centre = buildTargetView(withShots(['*.9', '10.4', '9.8'], [{}, { direction: 'N' }, { direction: 'SW' }]).shots);
  near(visibleExtent(centre, 'detail'), 1 / DETAIL_ZOOM_FACTOR, 'detalj');
  near(visibleExtent(buildTargetView(withShots(['3.0'], [{ direction: 'E' }]).shots), 'detail'), 1 / DETAIL_ZOOM_FACTOR, 'uavhengig av serien');
  const mixed = buildTargetView(withShots(['*.9', '10.4', '8.8'], [{}, { direction: 'N' }, { direction: 'SW' }]).shots);
  eq(visibleExtent(mixed, 'detail') < visibleExtent(mixed, 'auto'), true, 'tydelig større enn automatisk når et skudd er i 8-ringen');
  const s = viewer({ type: 'zoom', zoom: 'detail' }, { type: 'select', index: 1 }, { type: 'reset_series' }, { type: 'mode', mode: 'original' }, { type: 'mode', mode: 'digital' });
  eq(s.zoom, 'detail', 'beholdes ved ny serie og visningsbytte');
  eq(viewer({ type: 'zoom', zoom: 'detail' }, { type: 'zoom', zoom: 'full' }).zoom, 'full', 'ett trykk tilbake til hel skive');
});

test('detaljzoom: samme plassering, poeng, innertiere og skuddnummer på alle nivåer; data uendret', () => {
  const r = fixture('megalink-orskog');
  const snapshot = JSON.stringify(r);
  const calc = JSON.stringify(validateScorecard(r));
  for (const series of r.series) {
    const v = buildTargetView(series.shots);
    const before = JSON.stringify({ p: estimatedPlacements(v), v });
    for (const zoom of ['full', 'auto', 'detail'] as const) {
      visibleExtent(v, zoom);
      renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom }));
      eq(JSON.stringify({ p: estimatedPlacements(v), v }) === before, true, `${series.label} ${zoom}`);
    }
  }
  eq([JSON.stringify(r) === snapshot, JSON.stringify(validateScorecard(r)) === calc], [true, true], 'data og beregning uendret');
});

test('detaljzoom: skudd utenfor midten festes i kanten i egen retning og forsvinner ikke', () => {
  eq(pinToWindow(3, 4, 10), { dx: 3, dy: 4, outside: false }, 'innenfor');
  const p = pinToWindow(30, 40, 10);
  near(Math.hypot(p.dx, p.dy), 10, 'på kanten');
  near(Math.atan2(p.dy, p.dx), Math.atan2(40, 30), 'samme retning');
  eq(p.outside, true, 'merket');
});

test('detaljzoom: sidetekst viser zoomnivå, illustrativ merking, skudd i kanten og alle skuddnummer (statisk markup, ikke visuell test)', () => {
  const v = buildTargetView(withShots(['10.4', '9.1', '6.0'], [{ direction: 'N' }, { direction: 'E' }, { direction: 'S' }]).shots);
  const html = renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'detail' }));
  eq(html.includes('Zoom 4,5×'), true, 'zoomnivå');
  eq(html.includes(ESTIMATE_NOTICE), true, 'estimert-merking');
  eq(/\d utenfor utsnittet – vist i kanten/.test(html), true, 'kantmerknad');
  for (const n of ['>1<', '>2<', '>3<']) eq(html.includes(n), true, `skuddnummer ${n}`);
  const full = renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'full' }));
  eq([full.includes('Zoom '), full.includes('utenfor')], [false, false], 'hel skive uten zoommerking');
  const sw = renderToStaticMarkup(createElement(ZoomSwitch, { zoom: 'detail', onChange: () => {} }));
  const labels = ['Hel skive 1×', 'Normal 2,27×', 'Detalj 4,5×', 'Automatisk zoom'];
  eq(labels.map((l) => sw.indexOf(`aria-label="${l}"`) >= 0), [true, true, true, true], 'fire nivåer');
  const at = labels.map((l) => sw.indexOf(`aria-label="${l}"`));
  eq(at.every((p, i) => i === 0 || p > at[i - 1]), true, 'rekkefølge Hel, Normal, Detalj, Auto');
  eq(/aria-checked="true"[^>]*aria-label="Detalj 4,5×"/.test(sw), true, 'valgt');
});

const KONGSBERG = [
  ['*.7', '*.6', 'X.3', 'X.4', '*.5'],
  ['X.1', 'X.1', 'X.1', 'X.3', '9.7'],
  ['*.8', '9.9', 'X.3', 'X.2', '9.9'],
  ['X.2', '9.7', '9.9', '9.0', '*.7', 'X.3', '*.5', '*.5', '*.5', 'X.2'],
  ['*.6', 'X.0', 'X.3', 'X.0', 'X.0', 'X.1', 'X.1', 'X.3', '*.5', '9.9'],
];
const ARROWS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const arrowed = (notations: string[]) => withShots(notations, notations.map((_, i) => ({ direction: ARROWS[i % 8] })));

test('auto 4,5×: alle gyldige treff i 9-ringen eller bedre gir detaljnivå direkte (Kongsberg-serie 1–5)', () => {
  KONGSBERG.forEach((s, i) => {
    const v = buildTargetView(arrowed(s).shots);
    eq(autoUsesDetail(v), true, `serie ${i + 1}`);
    near(visibleExtent(v, 'auto'), 1 / DETAIL_ZOOM_FACTOR, `serie ${i + 1}`);
  });
});

test('auto 4,5×: markørene får plass i utsnittet, ingen festes i kanten', () => {
  for (const s of KONGSBERG) {
    const v = buildTargetView(arrowed(s).shots);
    const extent = visibleExtent(v, 'auto');
    for (const p of estimatedPlacements(v)) if (p.kind === 'placed' && p.radius / extent > 0.9 + 1e-9) throw new Error('markør for nær kanten');
    eq(renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'auto' })).includes('utenfor'), false, 'ingen kantmarkører');
  }
});

test('auto: ett skudd i 8-ringen eller dårligere gir nærmeste lavere nivå, aldri 4,5×', () => {
  const eight = buildTargetView(arrowed(['X.1', '9.5', '8.9']).shots);
  eq(autoUsesDetail(eight), false);
  near(visibleExtent(eight, 'auto'), MIN_ZOOM_EXTENT * ZOOM_MARGIN, 'svarten');
  const five = buildTargetView(arrowed(['X.1', '5.0']).shots);
  near(visibleExtent(five, 'auto'), ringOuterRadius(5) * ZOOM_MARGIN, 'ring 5');
});

test('auto: manglende data, bare bom, ukjent retning og målte treff håndteres trygt', () => {
  eq([autoUsesDetail(buildTargetView([])), visibleExtent(buildTargetView([]), 'auto')], [false, 1], 'tom serie');
  eq([autoUsesDetail(buildTargetView(withShots(['M', '0']).shots)), visibleExtent(buildTargetView(withShots(['M', '0']).shots), 'auto')], [false, 1], 'bare bom');
  eq(autoUsesDetail(buildTargetView(withShots(['9.4', '10.1']).shots)), true, 'ukjent retning: 9 listes under skiva, 10 i ringen');
  eq(autoUsesDetail(buildTargetView(withShots(['9.4', '6.1']).shots)), false, 'ukjent retning teller med sin ring');
  const v = buildTargetView(arrowed(['X.1', '9.9']).shots);
  eq(autoUsesDetail(v, [null, { x: 0.12, y: 0.1 }]), true, 'målt treff innenfor');
  eq(autoUsesDetail(v, [null, { x: 0.25, y: 0 }]), false, 'målt treff utenfor 4,5×-vinduet');
});

test('zoommodus: følger fra oversikt til stor visning, beholdes ved seriebytte og originalbilde, manuelt valg overstyres aldri', () => {
  for (const zoom of ['full', 'auto', 'detail'] as const) eq(viewerStateFor(zoom).zoom, zoom, `åpnes med ${zoom}`);
  eq(viewerStateFor('detail').selected, null, 'ellers som standard');
  const run = (zoom: 'full' | 'auto' | 'detail', ...actions: ViewerAction[]) => actions.reduce(viewerReducer, viewerStateFor(zoom));
  const kept = run('full', { type: 'reset_series' }, { type: 'mode', mode: 'original' }, { type: 'mode', mode: 'digital' }, { type: 'reset_series' });
  eq(kept.zoom, 'full', 'manuelt valg beholdes');
  const a = buildTargetView(arrowed(KONGSBERG[0]).shots);
  const b = buildTargetView(arrowed(['X.1', '7.2']).shots);
  eq(visibleExtent(a, 'auto') !== visibleExtent(b, 'auto'), true, 'auto kan gi ulik faktor per serie');
  eq([visibleExtent(a, 'full'), visibleExtent(b, 'full')], [1, 1], 'manuelt hel skive gjelder alle serier');
  eq([visibleExtent(a, 'detail'), visibleExtent(b, 'detail')], [1 / DETAIL_ZOOM_FACTOR, 1 / DETAIL_ZOOM_FACTOR], 'manuelt detalj gjelder alle serier');
});

test('kantmarkører: stiplet, antall vises, «Vis hele skiva» bare når handling finnes (statisk markup, ikke visuell mobiltest)', () => {
  const v = buildTargetView(arrowed(['X.1', '9.2', '6.0']).shots);
  const html = renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'detail', onShowFull: () => {} }));
  eq(html.includes('1 utenfor utsnittet'), true, 'antall');
  eq(html.includes('stroke-dasharray'), true, 'stiplet');
  eq(html.includes('aria-label="Vis hele skiva"'), true, 'retur');
  eq(renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'detail' })).includes('Vis hele skiva'), false, 'uten handling');
  eq(renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'full', onShowFull: () => {} })).includes('Vis hele skiva'), false, 'ikke på hel skive');
});

test('auto 4,5× skjuler aldri bom, ugyldige verdier eller skudd uten retning (statisk markup)', () => {
  const shots = withShots(['X.1', '9.8', 'M', 'Q7', '9.3'], [{ direction: 'N' }, { direction: 'E' }, {}, {}, {}]).shots;
  const v = buildTargetView(shots);
  eq(autoUsesDetail(v), true, 'bom, ugyldig og uten retning hindrer ikke 4,5×');
  const html = renderToStaticMarkup(createElement(DigitalTarget, { view: v, zoom: 'auto' }));
  for (const label of ['Bom', 'Ugyldig', 'Uten retning']) eq(html.includes(label), true, label);
  eq(v.sum, 28, 'treffdata og sum uendret');
});

test('auto: usikker retning holder seg i sin ring; ett skudd utenfor 9-ringen hindrer 4,5× selv om resten er tiere', () => {
  const unsure = buildTargetView(withShots(['X.1', '9.6'], [{ direction: 'N', directionUncertain: true }, { direction: 'S', directionUncertain: true }]).shots);
  eq(autoUsesDetail(unsure), true, 'usikker retning');
  const one = buildTargetView(arrowed(['X.1', 'X.2', '10.4', '10.0', '7.9']).shots);
  eq(autoUsesDetail(one), false, 'ett skudd i 7-ringen');
  eq(visibleExtent(one, 'auto') > 1 / DETAIL_ZOOM_FACTOR, true, 'lavere nivå');
  eq(renderToStaticMarkup(createElement(DigitalTarget, { view: one, zoom: 'auto' })).includes('utenfor utsnittet'), false, '7-eren vises i utsnittet');
});

test('auto: serie uten enkeltskudd gir hel skive; manuelt Detalj og Hel gjelder fortsatt', () => {
  const empty = buildTargetView([]);
  eq([autoUsesDetail(empty), visibleExtent(empty, 'auto'), visibleExtent(empty, 'full'), visibleExtent(empty, 'detail')], [false, 1, 1, 1 / DETAIL_ZOOM_FACTOR]);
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
if (failed > 0) throw new Error(`${failed} skivevisningstester feilet`);
