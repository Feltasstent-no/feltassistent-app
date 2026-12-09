import { parseShotNotation } from './notation';
import {
  CUSTOM_PROGRAM_ID,
  customProgram,
  extrasFor,
  findCatalogProgram,
  findExtra,
  matchClassKey,
  PROGRAM_CATALOG,
  SCOPE_LABELS,
  variantFor,
  type ClassVariant,
  type CustomProgramSpec,
  type ExtraAdjustment,
  type ExtraDefinition,
  type ProgramDefinition,
  type ProgramScope,
} from './program-catalog';
import { formatSegments, parseSegments, segmentsInRange, type Segment } from './program-tables-2027';
import type { ScorecardResult, ScorecardSeries } from './types';

/*
 * Program layer: classifies what was read against a chosen program. Pure and deterministic;
 * it never changes the reading. User choices come in as overrides keyed by series id.
 */

export type SeriesRole = 'sighter' | 'program' | 'omgang' | 'extra' | 'unclassified';
export type PositionCode = 'prone' | 'kneeling' | 'standing';
export type TimeSource = 'program' | 'manual';

export interface PositionPart {
  position: PositionCode;
  shots: number | null;
}

export interface ParsedPosition {
  /** Original notation, kept as printed or typed. */
  notation: string;
  parts: PositionPart[];
}

export const DEFAULT_PROGRAM_ID = 'free';

export function findProgram(id: string): ProgramDefinition {
  return findCatalogProgram(id) ?? PROGRAM_CATALOG[0];
}

export interface SeriesOverride {
  role?: SeriesRole;
  extraName?: string;
  positionNotation?: string;
  fixedTimeSeconds?: number | null;
  actualTimeSeconds?: number | null;
}

/** A named side competition the user added that is not in the catalogue. */
export interface CustomExtra {
  id: string;
  name: string;
  maxShots: number | null;
  maxTimeSeconds: number | null;
}

export interface ClassificationInput {
  programId: string;
  /** DFS class confirmed by the user (shooter_classes code). The read class text is kept as read. */
  classKey?: string | null;
  /** How much of a table program was shot; defaults to the complete program. */
  scope?: ProgramScope | null;
  distanceM?: number | null;
  /** Selected side competitions in shooting order (catalogue ids or custom extra ids). */
  extras?: string[];
  extraAdjustments?: Record<string, ExtraAdjustment>;
  customExtras?: CustomExtra[];
  custom?: CustomProgramSpec | null;
  overrides: Record<string, SeriesOverride>;
  /** Set only when saving: how the user confirmed the program. Never set by a preselection. */
  programConfirmation?: ProgramConfirmation;
}

export interface ProgramConfirmation {
  by: 'user';
  /** «Bekreft program» in the review step, or «Bekreft og lagre» with the choice shown on the save screen. */
  via: 'program_button' | 'save_button';
  /** True only for a DFS catalogue program with a class row; free setup, local and custom programs are false. */
  official: boolean;
}

export interface ResolvedExtra {
  id: string;
  name: string;
  maxShots: number | null;
  maxTimeSeconds: number | null;
  definition: ExtraDefinition | null;
  adjustment: ExtraAdjustment | null;
}

/** Selected extras; without an explicit choice the program's own default extras apply. */
export function resolveExtras(input: ClassificationInput, program: ProgramDefinition = findProgram(input.programId)): ResolvedExtra[] {
  return (input.extras ?? program.defaultExtras).flatMap((id): ResolvedExtra[] => {
    const def = findExtra(id);
    const adj = input.extraAdjustments?.[id] ?? null;
    if (def) {
      return [{
        id,
        name: def.name,
        maxShots: adj?.maxShots !== undefined ? adj.maxShots : def.maxShots,
        maxTimeSeconds: adj?.maxTimeSeconds !== undefined ? adj.maxTimeSeconds : def.maxTimeSeconds,
        definition: def,
        adjustment: adj,
      }];
    }
    const custom = input.customExtras?.find((x) => x.id === id);
    return custom ? [{ ...custom, definition: null, adjustment: adj }] : [];
  });
}

/** Shot counts follow the class row, so Jeger gets 9/6/15 rather than 15/10/25. A class without final has no complete 35. */
function tableProgram(base: ProgramDefinition, variant: ClassVariant, scope: ProgramScope): ProgramDefinition {
  const shots = variant.series!.map((s) => s.shots);
  const initial = shots[0] + shots[1] + shots[2];
  const main = initial + shots[3];
  const mInitial = { key: 'initial', label: `${initial}-skudd`, shots: initial };
  const mBase = { key: 'base', label: `${shots[3]}-skudd (grunnlag)`, shots: main, fromShots: initial };
  if (scope === 'initial') return { ...base, programShots: initial, milestones: [], omgang: null, mainLabel: `${initial}-skudd` };
  if (scope === 'main' || !variant.omgang) {
    return { ...base, programShots: main, milestones: [mInitial, mBase], omgang: null, mainLabel: `${main}-skudd` };
  }
  return {
    ...base,
    programShots: main,
    milestones: [mInitial, mBase, { key: 'main', label: `${main}-skudd`, shots: main }],
    omgang: variant.omgang,
    mainLabel: `${main + variant.omgang.shots}-skudd`,
  };
}

export interface ResolvedProgram {
  program: ProgramDefinition;
  variant: ClassVariant | null;
  scope: ProgramScope | null;
}

/** Catalogue program with the confirmed class variant and scope applied, or the user's own setup. */
export function resolveProgram(input: ClassificationInput): ResolvedProgram {
  if (input.programId === CUSTOM_PROGRAM_ID && input.custom) return { program: customProgram(input.custom), variant: null, scope: null };
  const base = findProgram(input.programId);
  const variant = variantFor(base, input.classKey);
  if (base.requiresClass) {
    if (!variant?.series) {
      return { program: { ...base, programShots: null, milestones: [], omgang: null, mainLabel: 'Resultat uten programoppsett' }, variant: null, scope: null };
    }
    const scope = input.scope ?? 'complete';
    return { program: tableProgram(base, variant, scope), variant, scope };
  }
  if (!variant || base.programShots === null) return { program: base, variant, scope: null };
  const omgang = variant.omgang;
  const milestones = omgang ? base.milestones : base.milestones.filter((m) => m.shots < base.programShots!);
  const mainLabel = base.omgang && !omgang ? `${base.programShots}-skudd` : base.mainLabel;
  return { program: { ...base, omgang, milestones, mainLabel }, variant, scope: null };
}

export const initialClassification: ClassificationInput = { programId: DEFAULT_PROGRAM_ID, overrides: {} };

export interface ClassifiedSeries {
  seriesId: string;
  order: number;
  originalName: string;
  normalizedName: string;
  role: SeriesRole;
  roleSource: 'auto' | 'user';
  extraName: string | null;
  /** Catalogue or custom extra id when the series was placed in a selected side competition. */
  extraId: string | null;
  shotCount: number;
  /** Single shots actually documented; differs from shotCount for a sum-only series. */
  documentedShots: number;
  /** Only the series sum is known; individual shots are not available and never constructed. */
  aggregateOnly: boolean;
  sum: number;
  innerTens: number;
  /** False when the inner tens of a sum-only series were not shown; innerTens is then not a count. */
  innerTensKnown: boolean;
  decimalSum: number | null;
  valid: boolean;
  position: ParsedPosition | null;
  positionSource: 'card' | 'user' | null;
  /** Position the class row prescribes for these shots, e.g. "6K+4L"; null without a table layout. */
  expectedPosition: string | null;
  fixedTimeSeconds: number | null;
  timeSource: TimeSource | null;
  /** Upper limit from the side competition; never used as the time actually spent. */
  maxTimeSeconds: number | null;
  actualTimeSeconds: number | null;
  uncertain: boolean;
  /** Placement inferred only from order and shot count, which a confirmed program settles. False for real identity conflicts. */
  placementInferred: boolean;
  notes: string[];
}

export interface Subtotal {
  key: string;
  label: string;
  sum: number;
  innerTens: number;
  innerTensKnown: boolean;
  decimalSum: number | null;
  shots: number;
  documentedShots: number;
  seriesIds: string[];
  /** False when the series layout does not line up with the expected shot count. */
  complete: boolean;
}

export interface ExtraCompetition extends Subtotal {
  name: string;
  extraId: string | null;
  fixedTimeSeconds: number | null;
  maxShots: number | null;
  maxTimeSeconds: number | null;
  /** Only from the user or the card; null when unknown. */
  actualTimeSeconds: number | null;
  rankingText: string | null;
  definition: ExtraDefinition | null;
  adjustment: ExtraAdjustment | null;
}

export interface ClassifiedScorecard {
  program: ProgramDefinition;
  variant: ClassVariant | null;
  scope: ProgramScope | null;
  /** Card details needed for the program that were not read and not set by the user. */
  missingMetadata: string[];
  selectedExtras: ResolvedExtra[];
  series: ClassifiedSeries[];
  sighters: Subtotal;
  milestones: Subtotal[];
  omgang: Subtotal | null;
  main: Subtotal;
  extras: ExtraCompetition[];
  unclassified: Subtotal;
  card: {
    computed: Subtotal;
    reportedTotal: number | null;
    reportedInnerTens: number | null;
    totalMatches: boolean | null;
    innerMatches: boolean | null;
  };
  issues: string[];
}

export interface OverviewSection {
  key: 'program' | 'extra' | 'unclassified' | 'sighter';
  title: string;
  items: ClassifiedSeries[];
}

const OVERVIEW_SECTIONS: { key: OverviewSection['key']; title: string; roles: SeriesRole[] }[] = [
  { key: 'program', title: 'Program', roles: ['program', 'omgang'] },
  { key: 'extra', title: 'Tilleggskonkurranser', roles: ['extra'] },
  { key: 'unclassified', title: 'Ikke plassert i programmet', roles: ['unclassified'] },
  { key: 'sighter', title: 'Prøveskudd', roles: ['sighter'] },
];

/** Non-empty overview groups in display order; sighters and extras never mix with the program. */
export function overviewSections(classified: ClassifiedScorecard): OverviewSection[] {
  return OVERVIEW_SECTIONS.map((s) => ({
    key: s.key,
    title: s.title,
    items: classified.series.filter((c) => s.roles.includes(c.role)),
  })).filter((s) => s.items.length > 0);
}

/** Name as the shooter knows it: "1. serie", "Grunnlag", "Omgang", "Prøveskudd" or the side competition. */
export function displayName(c: ClassifiedSeries, classified?: ClassifiedScorecard): string {
  if (c.role === 'extra' && c.extraName) return c.extraName;
  if (c.role !== 'program') return c.normalizedName;
  const base = classified?.milestones.find((m) => m.key === 'base');
  if (base && base.seriesIds.length === 1 && base.seriesIds[0] === c.seriesId) return 'Grunnlag';
  const numbered = /^Serie (\d+)$/.exec(c.normalizedName);
  return numbered ? `${numbered[1]}. serie` : c.normalizedName;
}

export const ROLE_LABELS: Record<SeriesRole, string> = {
  sighter: 'Prøveskudd',
  program: 'Programserie',
  omgang: 'Omgang',
  extra: 'Tilleggskonkurranse',
  unclassified: 'Uklassifisert',
};

const POSITION_WORDS: [RegExp, PositionCode][] = [
  [/\bligg(ende)?\b/i, 'prone'],
  [/\bkne(st[aå]ende)?\b/i, 'kneeling'],
  [/\bst[aå](ende)?\b/i, 'standing'],
];
const LETTER: Record<string, PositionCode> = { L: 'prone', K: 'kneeling', S: 'standing' };
const COMBINED = /^\s*\d+\s*[KLS](\s*\+\s*\d+\s*[KLS])+\s*$/i;

/** "6K+4L" gives six kneeling then four prone. Single words give one part with unknown count. */
export function parsePosition(text: string | null | undefined): ParsedPosition | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  const combined = raw.match(/\d+\s*[KLS](?:\s*\+\s*\d+\s*[KLS])+/i)?.[0];
  if (combined && COMBINED.test(combined)) {
    const parts = [...combined.matchAll(/(\d+)\s*([KLS])/gi)].map((m) => ({
      position: LETTER[m[2].toUpperCase()],
      shots: Number(m[1]),
    }));
    return { notation: combined.replace(/\s+/g, ''), parts };
  }
  for (const [re, position] of POSITION_WORDS) {
    const m = raw.match(re);
    if (m) return { notation: m[0], parts: [{ position, shots: null }] };
  }
  return null;
}

/** 75 -> "1:15". */
export function formatSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Accepts "1:15", "75" or "75s". Returns null for anything else. */
export function parseSeconds(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const mmss = t.match(/^(\d{1,3}):([0-5]\d)$/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const secs = t.match(/^(\d{1,5})\s*s?$/);
  return secs ? Number(secs[1]) : null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function seriesNumbers(series: ScorecardSeries) {
  if (series.shots.length === 0 && series.reportedSum !== null) {
    return { sum: series.reportedSum, innerTens: series.reportedInnerTens ?? 0, innerTensKnown: series.reportedInnerTens !== null, decimalSum: null, valid: true };
  }
  let sum = 0;
  let innerTens = 0;
  let decimal = 0;
  let allDecimals = series.shots.length > 0;
  let valid = true;
  for (const shot of series.shots) {
    const p = parseShotNotation(shot.notation);
    if (!p.ok) {
      valid = false;
      allDecimals = false;
      continue;
    }
    sum += p.points;
    if (p.isInnerTen) innerTens += 1;
    if (p.decimal === null) allDecimals = false;
    else decimal += p.decimal;
  }
  return { sum, innerTens, innerTensKnown: true, decimalSum: allDecimals ? round1(decimal) : null, valid };
}

/** Inner-ten count for display; an unknown count is never shown as 0. */
export function innerText(s: { innerTens: number; innerTensKnown: boolean }): string {
  return s.innerTensKnown ? String(s.innerTens) : '?';
}

/** Shots the series occupies in the program: documented shots, or the stated count of a sum-only series. */
export function programShotCount(series: ScorecardSeries): number {
  if (series.shots.length === 0 && series.reportedSum !== null) return series.expectedShotCount ?? 0;
  return series.shots.length;
}

function subtotal(key: string, label: string, list: ClassifiedSeries[], complete = true): Subtotal {
  return {
    key,
    label,
    sum: list.reduce((a, s) => a + s.sum, 0),
    innerTens: list.reduce((a, s) => a + s.innerTens, 0),
    innerTensKnown: list.every((s) => s.innerTensKnown),
    decimalSum:
      list.length > 0 && list.every((s) => s.decimalSum !== null)
        ? round1(list.reduce((a, s) => a + (s.decimalSum ?? 0), 0))
        : null,
    shots: list.reduce((a, s) => a + s.shotCount, 0),
    documentedShots: list.reduce((a, s) => a + s.documentedShots, 0),
    seriesIds: list.map((s) => s.seriesId),
    complete: complete && list.every((s) => s.valid),
  };
}

interface AutoRole {
  role: SeriesRole;
  uncertain: boolean;
  note: string | null;
  extra: ResolvedExtra | null;
  /** Placement inferred only from order and shot count; a confirmed program settles it. */
  inferred?: boolean;
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Omgang", "Mesterskapsomgang" and "Finale" name the final on cards. */
const OMGANG_LABEL = /omgang|finale/i;

const LETTER_OF: Record<PositionCode, Segment['position']> = { prone: 'L', kneeling: 'K', standing: 'S' };

/** The card's position as segments for a series of `count` shots; null when the card gives none. */
function cardSegments(position: ParsedPosition | null, count: number): Segment[] | null {
  if (!position) return null;
  if (position.parts.length === 1 && position.parts[0].shots === null) return [{ shots: count, position: LETTER_OF[position.parts[0].position] }];
  if (!position.parts.every((p) => p.shots !== null)) return null;
  return position.parts.reduce<Segment[]>((out, p) => {
    const last = out[out.length - 1];
    if (last && last.position === LETTER_OF[p.position]) last.shots += p.shots!;
    else out.push({ shots: p.shots!, position: LETTER_OF[p.position] });
    return out;
  }, []);
}

interface LayoutSlot {
  name: string;
  expected: Segment[];
  note: string | null;
}

/** Where a program series starting at `offset` sits in the class row: name, prescribed position and fit. */
function layoutSlot(program: ProgramDefinition, variant: ClassVariant, offset: number, count: number): LayoutSlot | null {
  const specs = variant.series;
  if (!specs || specs.length === 0) return null;
  const ends = specs.reduce<number[]>((a, s) => [...a, (a[a.length - 1] ?? 0) + s.shots], []);
  const end = offset + count;
  const first = ends.findIndex((e) => offset < e);
  const last = ends.findIndex((e) => end <= e);
  if (first === -1 || last === -1) return null;
  const startOf = (i: number) => (i === 0 ? 0 : ends[i - 1]);
  const segEnds = (i: number) =>
    parseSegments(specs[i].position).reduce<number[]>((a, s) => [...a, (a[a.length - 1] ?? startOf(i)) + s.shots], []);
  const okStart = offset === startOf(first) || (program.seriesMayBeSplit && segEnds(first).includes(offset));
  const okEnd = end === ends[last] || (program.seriesMayBeSplit && segEnds(last).includes(end));
  const part = first === last && (offset !== startOf(first) || end !== ends[last]);
  const name = first !== last ? `Serie ${first + 1}–${last + 1}` : part ? `Serie ${first + 1}, del ${offset === startOf(first) ? 1 : 2}` : `Serie ${first + 1}`;
  const notation = specs.map((s) => s.position).join('+');
  const note = okStart && okEnd
    ? null
    : part
      ? `${name}: serie ${first + 1} er delt i kilden, men ${program.alternative ?? 'programmet'} har den som én serie på ${specs[first].shots} skudd.`
      : `${name}: serien følger ikke programmets serieinndeling.`;
  return { name, expected: segmentsInRange(notation, offset, end), note };
}

function positionNote(name: string, expected: Segment[], card: Segment[] | null): string | null {
  if (!card || expected.length === 0 || expected.some((s) => s.position === 'V')) return null;
  const a = formatSegments(card);
  const b = formatSegments(expected);
  return a === b ? null : `${name}: stillingen i kilden (${a}) avviker fra programmet (${b}).`;
}

/** Size of the program series that starts exactly at `offset`, or null. */
function slotShotsAt(variant: ClassVariant | null, offset: number): number | null {
  let start = 0;
  for (const spec of variant?.series ?? []) {
    if (start === offset) return spec.shots;
    start += spec.shots;
  }
  return null;
}

function autoRole(
  series: ScorecardSeries,
  program: ProgramDefinition,
  count: number,
  filled: number,
  omgangTaken: boolean,
  pendingExtras: ResolvedExtra[],
): AutoRole {
  const plain = (role: SeriesRole, uncertain = false, note: string | null = null): AutoRole => ({ role, uncertain, note, extra: null });
  if (series.kind === 'sighter') return plain('sighter');
  if (program.programShots === null) return plain('program');

  const named = pendingExtras.find((x) =>
    new RegExp(x.definition?.labelPattern ?? `\\b${escapeRe(x.name).replace(/\s+/g, '\\s*')}\\b`, 'i').test(series.label),
  );
  if (named) return { role: 'extra', uncertain: false, note: null, extra: named };

  if (OMGANG_LABEL.test(series.label)) {
    return program.omgang && !omgangTaken
      ? plain('omgang')
      : plain('unclassified', true, `Merket «${series.label}» i kilden, men programmet har ingen (ledig) omgang for valgt klasse og omfang.`);
  }
  if (/35\s*-?\s*skudd/i.test(series.label) && filled === 0 && program.omgang && count === program.programShots + program.omgang.shots) {
    return plain('unclassified', true, 'Serien dekker hele programmet inkludert omgang. Delresultater kan ikke skilles uten seriene.');
  }
  if (!omgangTaken && filled + count <= program.programShots) return plain('program');
  if (filled === program.programShots && program.omgang && !omgangTaken && count === program.omgang.shots) {
    return { ...plain('omgang', true, 'Foreslått som omgang ut fra rekkefølge og antall skudd – bekreft.'), inferred: true };
  }
  const next = pendingExtras[0];
  if (next && filled === program.programShots && count > 0 && (next.maxShots === null || count <= next.maxShots)) {
    const missingOmgang = !!program.omgang && !omgangTaken;
    const short = next.maxShots !== null && count < next.maxShots;
    const notes = [
      missingOmgang ? 'Omgangen ble ikke funnet før denne serien – bekreft plasseringen.' : null,
      short ? `${next.name} har ${count} av maks ${next.maxShots} skudd.` : null,
    ].filter(Boolean);
    return { role: 'extra', uncertain: missingOmgang, note: notes.length ? notes.join(' ') : null, extra: next };
  }
  return plain(
    'unclassified',
    true,
    pendingExtras.length === 0 && (program.defaultExtras.length > 0 || filled === program.programShots)
      ? 'Serien passer ikke i programmet. Velg en tilleggskonkurranse for programmet, eller bekreft rollen her.'
      : 'Serien passer ikke i programmet. Bekreft om den er en tilleggskonkurranse og oppgi navnet.',
  );
}

export function classifyScorecard(result: ScorecardResult, input: ClassificationInput): ClassifiedScorecard {
  const { program, variant, scope } = resolveProgram(input);
  const selectedExtras = resolveExtras(input, program);
  const pending = [...selectedExtras];
  const issues: string[] = [];
  const deviations: string[] = [];
  const classified: ClassifiedSeries[] = [];
  let filled = 0;
  let omgangTaken = false;
  let programIndex = 0;
  const sighterCount = result.series.filter((s) => s.kind === 'sighter').length;
  let sighterIndex = 0;

  if (program.requiresClass && !variant) {
    const where = program.table ? `tabell ${program.table.tableId} (${program.table.title})` : 'programtabellen';
    issues.push(
      input.classKey
        ? `Valgt klasse står ikke i ${where}. Ingen standardoppsett brukes – velg en annen klasse eller et annet program.`
        : `Velg DFS-klasse. Serieoppsettet i ${where} avhenger av klassen, og ingen standardoppsett brukes uten klasse.`,
    );
  }

  result.series.forEach((series, i) => {
    const o = input.overrides[series.id] ?? {};
    // A sum-only series without a stated count occupies the program series it starts; never 0 shots.
    const sumOnlyUnknown = series.shots.length === 0 && series.reportedSum !== null && series.expectedShotCount === null;
    const fromProgram = sumOnlyUnknown && (o.role ?? 'program') === 'program' && !omgangTaken ? slotShotsAt(variant, filled) : null;
    const count = fromProgram ?? programShotCount(series);
    const auto = autoRole(series, program, count, filled, omgangTaken, pending);
    const role = o.role ?? auto.role;
    const userRole = o.role !== undefined;
    const numbers = seriesNumbers(series);
    const settled = !!input.programConfirmation && auto.inferred === true;
    const notes = userRole || settled || !auto.note ? [] : [auto.note];
    if (fromProgram !== null && role === 'program') notes.push(`Antall skudd (${fromProgram}) er hentet fra programmet; kilden viser bare seriesummen.`);
    const offset = filled;

    if (role === 'program') {
      filled += count;
      programIndex += 1;
    }
    if (role === 'omgang') omgangTaken = true;
    if (role === 'sighter') sighterIndex += 1;
    const autoExtra = role === 'extra' && auto.role === 'extra' ? auto.extra : null;
    if (autoExtra) pending.splice(pending.indexOf(autoExtra), 1);

    const position = parsePosition(o.positionNotation ?? series.positionText ?? series.label);
    const positionSource = o.positionNotation !== undefined ? 'user' : position ? 'card' : null;
    const partShots = position?.parts.every((p) => p.shots !== null)
      ? position.parts.reduce((a, p) => a + (p.shots ?? 0), 0)
      : null;
    if (partShots !== null && partShots !== count) {
      notes.push(`Stillingen ${position!.notation} gir ${partShots} skudd, serien har ${count}.`);
    }

    const slot = role === 'program' && variant ? layoutSlot(program, variant, offset, count) : null;
    const expected = slot?.expected ?? (role === 'omgang' && variant?.finalNotation ? parseSegments(variant.finalNotation) : []);
    const label = slot?.name ?? (role === 'omgang' ? 'Omgang' : `Serie ${programIndex}`);
    const posNote = role === 'program' || role === 'omgang' ? positionNote(label, expected, cardSegments(position, count)) : null;
    for (const n of [slot?.note ?? null, posNote]) {
      if (n) {
        notes.push(n);
        deviations.push(n);
      }
    }
    if (role === 'sighter' && programIndex > 0) notes.push('Prøveskudd mellom tellende serier – teller ikke i noe resultat.');

    let fixedTimeSeconds: number | null = null;
    let timeSource: TimeSource | null = null;
    if (o.fixedTimeSeconds !== undefined && o.fixedTimeSeconds !== null) {
      fixedTimeSeconds = o.fixedTimeSeconds;
      timeSource = 'manual';
    } else if (o.fixedTimeSeconds === undefined && role === 'omgang' && program.omgang?.fixedTimeSeconds != null) {
      fixedTimeSeconds = program.omgang.fixedTimeSeconds;
      timeSource = 'program';
    }

    const extraName = role === 'extra' ? (o.extraName?.trim() || autoExtra?.name || null) : null;
    if (role === 'extra' && !extraName) notes.push('Tilleggskonkurransen mangler navn.');
    const maxTimeSeconds = autoExtra?.maxTimeSeconds ?? null;
    const actualTimeSeconds = o.actualTimeSeconds ?? null;
    if (maxTimeSeconds !== null && actualTimeSeconds !== null && actualTimeSeconds > maxTimeSeconds) {
      notes.push(`Brukt tid ${formatSeconds(actualTimeSeconds)} er over makstiden ${formatSeconds(maxTimeSeconds)}.`);
    }

    const normalizedName =
      role === 'sighter'
        ? sighterCount > 1 ? `Prøveskudd ${sighterIndex}` : 'Prøveskudd'
        : role === 'program'
          ? label
          : role === 'omgang'
            ? 'Omgang'
            : role === 'extra'
              ? extraName ?? 'Tilleggskonkurranse uten navn'
              : series.label;

    classified.push({
      seriesId: series.id,
      order: i + 1,
      originalName: series.label,
      normalizedName,
      role,
      roleSource: userRole ? 'user' : 'auto',
      extraName,
      extraId: autoExtra?.id ?? null,
      shotCount: count,
      documentedShots: series.shots.length,
      aggregateOnly: series.shots.length === 0 && series.reportedSum !== null,
      ...numbers,
      position,
      positionSource,
      expectedPosition: expected.length > 0 ? formatSegments(expected) : null,
      fixedTimeSeconds,
      timeSource,
      maxTimeSeconds,
      actualTimeSeconds,
      // A confirmed program settles only inferred placement; real identity conflicts still need a choice.
      uncertain: !userRole && auto.uncertain && !settled,
      placementInferred: !userRole && auto.inferred === true,
      notes,
    });
  });

  const byRole = (role: SeriesRole) => classified.filter((s) => s.role === role);
  const programSeries = byRole('program');

  const milestones = program.milestones.map((m) => {
    const from = m.fromShots ?? 0;
    const range: ClassifiedSeries[] = [];
    let start = 0;
    let aligned = true;
    for (const s of programSeries) {
      const end = start + s.shotCount;
      if (end > from && start < m.shots) {
        range.push(s);
        if (start < from || end > m.shots) aligned = false;
      }
      start = end;
    }
    const shots = range.reduce((a, s) => a + s.shotCount, 0);
    const complete = aligned && shots === m.shots - from;
    if (!complete) issues.push(`${m.label}: programseriene gir ikke nøyaktig ${m.shots - from} skudd (har ${shots}).`);
    return subtotal(m.key, m.label, range, complete);
  });

  const omgangSeries = byRole('omgang');
  const omgang = program.omgang ? subtotal('omgang', 'Omgang', omgangSeries, omgangSeries.length === 1) : null;
  if (program.omgang && omgangSeries.length !== 1) issues.push(`Programmet forventer én omgang, fant ${omgangSeries.length}.`);
  if (omgang && omgangSeries.length === 1 && omgang.shots !== program.omgang!.shots) {
    issues.push(`Omgangen har ${omgang.shots} skudd, programmet forventer ${program.omgang!.shots}.`);
    omgang.complete = false;
  }
  if (!program.omgang && omgangSeries.length > 0) issues.push('Programmet har ingen omgang for valgt klasse, men en serie er satt som omgang.');

  const programShotsOk = program.programShots === null || programSeries.reduce((a, s) => a + s.shotCount, 0) === program.programShots;
  if (!programShotsOk) issues.push(`Programseriene skal ha ${program.programShots} skudd til sammen.`);
  const main = subtotal('main', program.mainLabel, [...programSeries, ...omgangSeries], programShotsOk && (omgang?.complete ?? true));

  const extraGroups = new Map<string, ClassifiedSeries[]>();
  byRole('extra').forEach((s) => {
    const name = s.extraName ?? 'Tilleggskonkurranse uten navn';
    extraGroups.set(name, [...(extraGroups.get(name) ?? []), s]);
  });
  const extras: ExtraCompetition[] = [...extraGroups].map(([name, list], i) => {
    const resolved = selectedExtras.find((x) => x.id === list.find((s) => s.extraId)?.extraId) ?? null;
    const sub = subtotal(`extra-${i}`, name, list);
    if (resolved?.maxShots != null && sub.shots > resolved.maxShots) {
      issues.push(`${name}: ${sub.shots} skudd, maks ${resolved.maxShots}.`);
      sub.complete = false;
    }
    const times = list.map((s) => s.actualTimeSeconds);
    return {
      ...sub,
      name,
      extraId: resolved?.id ?? null,
      fixedTimeSeconds: list.length === 1 ? list[0].fixedTimeSeconds : null,
      maxShots: resolved?.maxShots ?? null,
      maxTimeSeconds: resolved?.maxTimeSeconds ?? null,
      actualTimeSeconds: times.every((t) => t !== null) ? times.reduce((a, t) => a + (t ?? 0), 0) : null,
      rankingText: resolved?.definition?.rankingText ?? null,
      definition: resolved?.definition ?? null,
      adjustment: resolved?.adjustment ?? null,
    };
  });
  pending.forEach((x) => issues.push(`Valgt tilleggskonkurranse ${x.name} ble ikke funnet i kilden.`));

  const unclassified = subtotal('unclassified', 'Uklassifisert', byRole('unclassified'));
  if (unclassified.seriesIds.length > 0) issues.push(`${unclassified.seriesIds.length} serie(r) er ikke klassifisert.`);
  issues.push(...deviations);

  const missingMetadata: string[] = [];
  if (program.level !== 'training') {
    if ((input.distanceM ?? result.metadata.distanceMeters) == null) missingMetadata.push('Avstand');
    if (result.metadata.position === 'unknown' && !result.series.some((s) => s.positionText)) missingMetadata.push('Stilling');
  }

  const cardComputed = subtotal('card', 'Akkumulert i kilden', classified.filter((s) => s.role !== 'sighter'));
  const card = {
    computed: cardComputed,
    reportedTotal: result.reportedTotal,
    reportedInnerTens: result.reportedInnerTens,
    totalMatches: result.reportedTotal === null ? null : result.reportedTotal === cardComputed.sum,
    innerMatches: result.reportedInnerTens === null || !cardComputed.innerTensKnown ? null : result.reportedInnerTens === cardComputed.innerTens,
  };

  return {
    program,
    variant,
    scope,
    missingMetadata,
    selectedExtras,
    series: classified,
    sighters: subtotal('sighters', 'Prøveskudd', byRole('sighter')),
    milestones,
    omgang,
    main,
    extras,
    unclassified,
    card,
    issues,
  };
}

export interface SetupSuggestion {
  programId: string;
  scope: ProgramScope;
  extras: string[];
  classKey: string | null;
  distanceM: number | null;
  reasons: string[];
  /** Real deviations between the source and the program; a suggestion is never certain only because the total fits. */
  warnings: string[];
  /** Details the source does not give; kept apart from deviations so they can be shown once for all suggestions. */
  missing: SuggestionGap[];
  score: number;
}

export type SuggestionGap = 'class' | 'distance' | 'positions';

interface LayoutFit {
  scope: ProgramScope;
  used: number;
  reasons: string[];
  warnings: string[];
  positionsSeen: boolean;
  score: number;
}

/** How well the counting series fit one class row, using shot counts, series split, positions and names. */
function fitLayout(program: ProgramDefinition, variant: ClassVariant, counting: ScorecardSeries[]): LayoutFit | null {
  const specs = variant.series!;
  const initial = specs[0].shots + specs[1].shots + specs[2].shots;
  const mainShots = initial + specs[3].shots;
  const reasons: string[] = [];
  const warnings: string[] = [];
  let score = 0;
  let offset = 0;
  let used = 0;
  let positionsSeen = 0;
  while (used < counting.length && offset < mainShots) {
    const s = counting[used];
    if (OMGANG_LABEL.test(s.label) || /ola\s*five/i.test(s.label)) break;
    const slot = layoutSlot(program, variant, offset, s.shots.length);
    if (!slot) break;
    if (slot.note) {
      warnings.push(slot.note);
      score += 2;
    }
    const card = cardSegments(parsePosition(s.positionText ?? s.label), s.shots.length);
    if (card) positionsSeen += 1;
    const pos = positionNote(slot.name, slot.expected, card);
    if (pos) {
      warnings.push(pos);
      score += 3;
    }
    offset += s.shots.length;
    used += 1;
  }
  if (offset === 0) return null;
  if (positionsSeen > 0 && score === 0) reasons.push('stillinger i kilden stemmer med klasseraden');
  if (counting.slice(0, used).length > 4 && program.seriesMayBeSplit) reasons.push('serie 4 er delt i to (5+5)');

  let scope: ProgramScope;
  if (offset === mainShots) {
    const next = counting[used];
    const final = variant.omgang;
    if (final && next && (OMGANG_LABEL.test(next.label) || next.shots.length === final.shots) && !/ola\s*five/i.test(next.label)) {
      scope = 'complete';
      used += 1;
      reasons.push(`${mainShots} skudd hovedskyting fulgt av ${next.shots.length} skudd omgang`);
      if (next.shots.length !== final.shots) {
        warnings.push(`Omgangen har ${next.shots.length} skudd, klassen skal ha ${final.shots}.`);
        score += 2;
      }
    } else {
      scope = final ? 'main' : 'complete';
      reasons.push(final ? `${mainShots} skudd hovedskyting uten omgang` : `${mainShots} skudd – klassen har ingen omgang`);
    }
  } else if (offset === initial) {
    scope = 'initial';
    reasons.push(`${initial} skudd innledende delprogram`);
  } else {
    scope = 'main';
    warnings.push(`De tellende seriene gir ${offset} skudd før omgang/tillegg; klassen skal ha ${mainShots}. Manglende skudd fylles ikke inn.`);
    score += 5;
  }
  return { scope, used, reasons, warnings, positionsSeen: positionsSeen > 0, score };
}

/**
 * Deterministic program suggestions from what was read, best fit first. Several programs can fit the same card;
 * all are returned so the user chooses. Nothing is applied without the user confirming. A ranking class (e.g. from
 * «Min profil») only orders the layouts; it is never treated as read and never removes a program.
 */
export function suggestSetups(
  result: ScorecardResult,
  classes: { class_key: string; class_name: string }[] = [],
  rankingClassKey: string | null = null,
): SetupSuggestion[] {
  const counting = result.series.filter((s) => s.kind === 'counting');
  if (counting.length === 0) return [];
  const text = `${result.metadata.program} ${result.details?.targetDefinition ?? ''}`;
  const distanceM = result.metadata.distanceMeters ?? (/\b15\s*m\b/i.test(text) ? 15 : null);
  const classKey = matchClassKey(result.details?.classField || result.metadata.shooterClass, classes);
  const ola = findExtra('ola-five')!;

  const out: SetupSuggestion[] = [];
  for (const program of PROGRAM_CATALOG.filter((p) => p.selectable && p.level === 'official')) {
    if (distanceM !== null && !program.distances.includes(distanceM)) continue;
    const fitsOf = (key: string | null) =>
      (key ? program.classVariants.filter((v) => v.classes.includes(key)) : program.classVariants)
        .filter((v) => v.series)
        .map((v) => fitLayout(program, v, counting))
        .filter((f): f is LayoutFit => f !== null)
        .sort((a, b) => a.score - b.score);
    const ranked = !classKey && rankingClassKey ? fitsOf(rankingClassKey) : [];
    const fit = classKey ? fitsOf(classKey)[0] : (ranked[0] ?? fitsOf(null)[0]);
    if (!fit) continue;

    const reasons = [...fit.reasons];
    const warnings = [...fit.warnings];
    const missing: SuggestionGap[] = fit.positionsSeen ? [] : ['positions'];
    let score = fit.score;
    if (classKey) reasons.push('klassefeltet i kilden');
    else {
      missing.push('class');
      score += ranked.length > 0 ? 0.5 : 1;
      if (ranked.length > 0) reasons.push('klasse fra Min profil (ikke avlest)');
    }
    if (distanceM === null) {
      missing.push('distance');
      score += 1;
    } else reasons.push(`avstand ${distanceM} m avlest`);

    const rest = counting.slice(fit.used);
    const olaAllowed = extrasFor(classKey, distanceM).some((x) => x.id === ola.id);
    const olaNamed = rest.some((s) => /ola\s*five/i.test(s.label));
    const olaLike = olaAllowed && (olaNamed || (rest.length === 1 && rest[0].shots.length <= (ola.maxShots ?? 5)));
    if (olaLike) reasons.push(olaNamed ? 'serie merket Ola Five' : 'én serie på inntil 5 skudd etter programmet (mulig Ola Five – bekreft)');
    const leftover = rest.length - (olaLike ? 1 : 0);
    if (leftover > 0) {
      warnings.push(`${leftover} serie(r) etter programmet passer ikke og blir stående uklassifisert.`);
      score += 2;
    }
    out.push({ programId: program.id, scope: fit.scope, extras: olaLike ? [ola.id] : [], classKey, distanceM, reasons, warnings, missing, score });
  }
  return out.sort((a, b) => a.score - b.score);
}

/** Applies a suggested setup; the class is only replaced when the suggestion names one. */
export function applySetupSuggestion(c: ClassificationInput, s: SetupSuggestion): ClassificationInput {
  const p = findCatalogProgram(s.programId);
  const d = s.distanceM ?? (p && p.distances.length === 1 ? p.distances[0] : c.distanceM);
  return { ...c, programId: s.programId, scope: s.scope, extras: s.extras, distanceM: d, classKey: s.classKey ?? c.classKey };
}

/**
 * The only suggestion when it can be preselected without hiding doubt: one fitting program, class and
 * distance read from the card, no warnings and nothing left for the user to confirm.
 */
export function unambiguousSuggestion(suggestions: SetupSuggestion[]): SetupSuggestion | null {
  if (suggestions.length !== 1) return null;
  const [s] = suggestions;
  if (s.classKey === null || s.distanceM === null || s.warnings.length > 0 || s.missing.length > 0) return null;
  return s.reasons.some((r) => /bekreft/i.test(r)) ? null : s;
}

export function suggestionLabel(s: SetupSuggestion): string {
  const p = findProgram(s.programId);
  return `${p.name} – ${SCOPE_LABELS[s.scope].toLowerCase()}${s.extras.includes('ola-five') ? ' + Ola Five' : ''}`;
}


/**
 * Position text for a series: what the source or the user stated, otherwise what the confirmed program
 * prescribes, marked «iht. program» so it is never taken for a reading. Null when neither is known.
 */
export function positionLabel(c: Pick<ClassifiedSeries, 'position' | 'positionSource' | 'expectedPosition'>): string | null {
  if (c.position) return c.positionSource === 'user' ? `${c.position.notation} – bekreftet` : c.position.notation;
  if (c.expectedPosition) return `${positionWord(c.expectedPosition)} – iht. program`;
  return null;
}

const SINGLE_POSITION: Record<string, string> = { L: 'Liggende', K: 'Kne', S: 'Stående' };

/** «10L» reads as «Liggende»; mixed rows such as «6K+4L» keep their notation. */
function positionWord(notation: string): string {
  const m = /^\d+([LKS])$/.exec(notation);
  return m ? SINGLE_POSITION[m[1]] : notation;
}
