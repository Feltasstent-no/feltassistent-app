import { renderToStaticMarkup } from 'react-dom/server';
import { ResultKindChoice } from '../components/scorecard-import/ResultKindChoice';
import { SCORECARD_AI_SCHEMA_VERSIONS } from './scorecard/ai-contract';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import {
  allowsRangeScoring,
  dedupeHolds,
  detectResultKind,
  effectiveResultKind,
  FIELD_CONTRACT_V4_DRAFT,
  fieldResultIssues,
  fieldTotals,
  normalizeFieldReadingV4,
  validateFieldHold,
  type FieldHold,
  type FieldResult,
} from './scorecard/field-result';
import { seriesImageOption } from './scorecard/history-sources';
import fieldSource from './scorecard/field-result.ts?raw';

/*
 * P2-B.8 milepæl A: feltresultater. «logikk» kaller funksjoner direkte, «statisk markup» rendrer til statisk HTML.
 * Ingen nettleser, database, lagring eller AI-kall. Feltverdiene er konstruerte eksempler.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function ok(cond: boolean, label: string) {
  if (!cond) throw new Error(label);
}

const hold = (n: number | null, shots: number | null, hits: number | null, inner: number | null, misses: number | null = null, extra: Partial<FieldHold> = {}): FieldHold => ({
  id: `h${n ?? 'x'}-${Math.random().toString(36).slice(2, 6)}`,
  holdNumber: n,
  originalName: n === null ? null : `Hold ${n}`,
  shots,
  hits,
  innerHits: inner,
  misses,
  sourceImageId: null,
  crop: null,
  identityConfirmed: true,
  ...extra,
});
const codes = (h: FieldHold) => validateFieldHold(h).map((i) => i.code);
const field = (holds: FieldHold[]): FieldResult => ({ eventName: null, date: null, organizer: null, shooter: null, className: null, source: null, holds });

test('logikk: ringavlesning er banestevne; tom avlesning er ukjent; felt gjettes aldri', () => {
  const ring = { ...createEmptyScorecard(), series: [{ ...createSeries('counting', 'Serie 1'), shots: ['X', '10', '9'].map((n) => createShot(n)) }] };
  eq(detectResultKind(ring), 'bane');
  eq(detectResultKind({ series: [] }), 'ukjent');
  eq(detectResultKind({ series: [{ ...createSeries('counting', 'S'), shots: [], reportedSum: null }] }), 'ukjent', 'tom serie');
  eq(detectResultKind({ series: [{ ...createSeries('counting', 'S'), reportedSum: 48 }] }), 'bane', 'bare seriesum');
});

test('logikk: brukeren kan rette resultattypen; felt og ukjent gir ingen banepoeng', () => {
  eq(effectiveResultKind('bane', null), 'bane');
  eq(effectiveResultKind('bane', 'felt'), 'felt');
  eq(effectiveResultKind('ukjent', 'bane'), 'bane');
  eq((['bane', 'felt', 'ukjent'] as const).map(allowsRangeScoring), [true, false, false]);
});

test('logikk: innertreff ≤ treff ≤ skudd', () => {
  eq(codes(hold(1, 6, 6, 4, 0)), []);
  eq(codes(hold(1, 6, 4, 5)), ['inner_over_hits']);
  eq(codes(hold(1, 6, 7, 2)), ['hits_over_shots']);
});

test('logikk: bom må stemme med skudd minus treff', () => {
  eq(codes(hold(1, 6, 5, 2, 1)), []);
  eq(codes(hold(1, 6, 5, 2, 2)), ['misses_mismatch']);
  eq(codes(hold(1, null, 5, 2, 9)), [], 'ukjente skudd kan ikke kontrolleres');
});

test('logikk: ugyldige tall avvises', () => {
  eq(codes(hold(1, 6, -1, 0)), ['invalid_number']);
  eq(codes(hold(1, 6, 2.5, 0)), ['invalid_number']);
});

test('logikk: samme hold fra to bilder telles én gang; ulike verdier er konflikt', () => {
  const a = hold(1, 6, 6, 3);
  const same = hold(1, 6, 6, 3);
  const diff = hold(1, 6, 5, 3);
  const d = dedupeHolds([a, same, hold(2, 6, 5, 2)]);
  eq([d.unique.length, d.repeats, d.conflicts.length], [2, [same.id], 0]);
  eq(dedupeHolds([a, diff]).conflicts.map((c) => c.code), ['duplicate_hold']);
  eq(fieldTotals([a, same, hold(2, 6, 5, 2)]), { holds: 2, hits: 11, innerHits: 5, shots: 12 }, 'ingen dobbelttelling');
});

test('logikk: ukjent verdi gir ukjent sum, aldri 0', () => {
  eq(fieldTotals([hold(1, 6, 6, null), hold(2, 6, 4, 2)]), { holds: 2, hits: 10, innerHits: null, shots: 12 });
  eq(dedupeHolds([hold(null, 6, 6, 1), hold(null, 6, 6, 1)]).unique.length, 2, 'hold uten nummer slås aldri sammen');
});

test('logikk: holdidentitet må bekreftes av brukeren', () => {
  const r = field([hold(1, 6, 6, 3), hold(2, 6, 5, 2, null, { identityConfirmed: false })]);
  eq(fieldResultIssues(r).map((i) => i.code), ['identity_unconfirmed']);
});

test('logikk: v4-utkast leses defensivt; mangler blir ukjent', () => {
  const n = normalizeFieldReadingV4({
    schemaVersion: 4,
    resultKind: 'felt',
    metadata: { eventName: ' Feltstevne ', date: '2026-06-01', organizer: 42, shooter: '', className: 'V55' },
    holds: [
      { holdNumber: 1, originalName: 'Hold 1', shots: 6, hits: 6, innerHits: 4, misses: 0, crop: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } },
      { holdNumber: '2', shots: -1, hits: 'fem', crop: { x: 0.9, y: 0, w: 0.5, h: 0.5 } },
    ],
  });
  ok(n !== null, 'lest');
  eq([n!.kind, n!.result.eventName, n!.result.date, n!.result.organizer, n!.result.shooter, n!.result.className], ['felt', 'Feltstevne', '2026-06-01', null, null, 'V55']);
  const [h1, h2] = n!.result.holds;
  eq([h1.holdNumber, h1.shots, h1.hits, h1.innerHits, h1.misses, h1.crop, h1.identityConfirmed], [1, 6, 6, 4, 0, { x: 0.1, y: 0.1, w: 0.3, h: 0.3 }, false]);
  eq([h2.holdNumber, h2.shots, h2.hits, h2.innerHits, h2.crop], [null, null, null, null, null], 'ukjent, ikke 0');
  eq(normalizeFieldReadingV4({ schemaVersion: 3, holds: [] }), null, 'feil versjon');
  eq(normalizeFieldReadingV4('tekst'), null);
});

test('logikk: v4-kontrakten er bare et utkast; aktive versjoner er uendret', () => {
  eq(FIELD_CONTRACT_V4_DRAFT, { schemaVersion: 4, active: false });
  eq([...SCORECARD_AI_SCHEMA_VERSIONS], [1, 2, 3]);
});

test('logikk: bilde per hold – utsnitt, ellers helt bilde, ellers ingen bildeknapp', () => {
  eq([seriesImageOption(true, true), seriesImageOption(true, false), seriesImageOption(false, true)], ['crop', 'whole', 'none']);
});

test('logikk: feltmodulen logger ikke ammunisjon og kaller ikke AI eller database', () => {
  ['logWeaponShots', 'deductAmmo', 'supabase', 'fetch(', 'rpc('].forEach((t) => ok(!fieldSource.includes(t), t));
});

test('statisk markup: resultattypevelger viser felt-merknad og ukjent-varsel', () => {
  const felt = renderToStaticMarkup(<ResultKindChoice detected="bane" value="felt" onChange={() => undefined} />);
  ok(felt.includes('Avlest som banestevne'), 'avlest type');
  ok(felt.includes('aldri om til banepoeng'), 'felt-merknad');
  ok(/aria-checked="true"[^>]*>Feltstevne/.test(felt), 'felt valgt');
  const unknown = renderToStaticMarkup(<ResultKindChoice detected="ukjent" value="ukjent" onChange={() => undefined} />);
  ok(unknown.includes('Velg om dette er et banestevne eller feltstevne'), 'ukjent-varsel');
  const bane = renderToStaticMarkup(<ResultKindChoice detected="bane" value="bane" onChange={() => undefined} />);
  ok(!bane.includes('banepoeng') && !bane.includes('Velg om'), 'ingen merknad for bane');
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
