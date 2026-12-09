import { TABLES_2027, segmentShots, type ProgramTable, type TableRow } from './program-tables-2027';

/*
 * Local, versioned DFS program catalogue for the scorecard lab. Nothing here is stored in the database.
 * Every definition carries its source and verification status; unverified details are marked, never assumed.
 * Rule: an id without suffix is the 2026 edition, later editions get "@<version>". Existing ids are never reused.
 * Skytterboka 2027 rev. 1 is the active rule set; 2026 editions stay resolvable as history but are not offered.
 */

export type RuleVersion = '2026' | '2027';
export type Verification = 'verified' | 'partially_verified' | 'needs_confirmation';
export type ProgramLevel = 'official' | 'subprogram' | 'local' | 'custom' | 'training';
export type Discipline = 'bane' | 'any';
export type ProgramScope = 'initial' | 'main' | 'complete';

export interface SourceRef {
  title: string;
  url: string | null;
  section: string | null;
}

export interface ProgramMilestone {
  key: string;
  label: string;
  /** Last shot (exclusive) of the range, counted over program series. */
  shots: number;
  /** First shot of the range; 0 when omitted (a running total). */
  fromShots?: number;
}

export interface SeriesSpec {
  shots: number;
  /** Position notation as printed, e.g. "Liggende" or "6K+4L". */
  position: string;
  timeSeconds: number | null;
  /** Omitted means inherited from the class, then the program. */
  verification?: Verification;
  timeVerification?: Verification;
}

export interface OmgangSpec {
  shots: number;
  fixedTimeSeconds: number | null;
  verification?: Verification;
  timeVerification?: Verification;
}

export interface ClassVariant {
  key: string;
  label: string;
  /** shooter_classes codes. */
  classes: string[];
  omgang: OmgangSpec | null;
  series: SeriesSpec[] | null;
  note: string | null;
  /** Final as printed in a 2027 table (e.g. "10L"); null when the class has no final there. */
  finalNotation?: string | null;
  /** Omitted means inherited from the program. */
  verification?: Verification;
  timeVerification?: Verification;
}

/** Documented time rule that is never applied automatically in place of the ordinary times. */
export interface SpecialTimeRule {
  key: string;
  text: string;
  verification: Verification;
}

export interface ProgramTableRef {
  tableId: string;
  title: string;
  printedPage: number;
  pdfPage: number;
  revision: number;
}

export interface ProgramDefinition {
  id: string;
  familyId: string;
  name: string;
  kind: 'competition' | 'training';
  level: ProgramLevel;
  discipline: Discipline;
  /** Empty means any distance. */
  distances: number[];
  ruleVersion: RuleVersion | null;
  validFrom: string | null;
  validTo: string | null;
  description: string;
  /** Shots in ordinary program series before omgang. Null means no fixed layout. */
  programShots: number | null;
  milestones: ProgramMilestone[];
  omgang: OmgangSpec | null;
  mainLabel: string;
  /** Null means every class. */
  classes: string[] | null;
  classVariants: ClassVariant[];
  /** True when the layout comes only from the class row; unknown classes then get no layout. */
  requiresClass: boolean;
  /** Offered in the program picker. Historical editions stay resolvable but are not offered. */
  selectable: boolean;
  /** "Alternativ 1/2" for 15 m; null where the table has one layout. */
  alternative: string | null;
  table: ProgramTableRef | null;
  /** Series 4 may be printed as one series per segment (alternativ 2). */
  seriesMayBeSplit: boolean;
  defaultExtras: string[];
  basedOn: string | null;
  sources: SourceRef[];
  /** Class split, series layout and shot counts. */
  verification: Verification;
  /** Fixed shooting times, kept separate from the layout. */
  timeVerification: Verification;
  /** Fixed time for the ordinary sighter series; a maximum, never the time actually used. */
  sighterTimeSeconds?: number | null;
  sighterNote?: string | null;
  specialTimeRules?: SpecialTimeRule[];
  uncertainty: string[];
  /** Short source line shown under the picker. */
  source: string;
}

export interface ExtraDefinition {
  id: string;
  name: string;
  maxShots: number | null;
  maxTimeSeconds: number | null;
  sighters: boolean;
  /** Ranking keys in priority order; 'time' is actual elapsed time, never the max time. */
  ranking: ('points' | 'innerTens' | 'time')[];
  rankingText: string;
  excludedClasses: string[];
  /** Null means every class not excluded. */
  onlyClasses: string[] | null;
  /** Null means every distance. */
  distances: number[] | null;
  /** Series label on the card that names this competition (regex source, case-insensitive). */
  labelPattern: string | null;
  sources: SourceRef[];
  verification: Verification;
  uncertainty: string[];
}

export interface ExtraAdjustment {
  maxShots?: number | null;
  maxTimeSeconds?: number | null;
  note?: string;
}

export interface CustomProgramSpec {
  name: string;
  programShots: number;
  milestones: number[];
  omgangShots: number | null;
  omgangTimeSeconds: number | null;
}

export interface QuickPick {
  id: string;
  label: string;
  programId: string;
  scope: ProgramScope;
  extras: string[];
}

export const ACTIVE_RULE_VERSION: RuleVersion = '2027';

export const RULE_VERSIONS: { version: RuleVersion; label: string; revision: number | null; validFrom: string; validTo: string | null }[] = [
  { version: '2026', label: 'Skytterboka 2026', revision: null, validFrom: '2026-01-01', validTo: '2026-09-30' },
  { version: '2027', label: 'Skytterboka 2027', revision: 1, validFrom: '2026-10-01', validTo: null },
];

export const VERIFICATION_LABELS: Record<Verification, string> = {
  verified: 'Verifisert',
  partially_verified: 'Delvis verifisert',
  needs_confirmation: 'Må bekreftes',
};

export const LEVEL_LABELS: Record<ProgramLevel, string> = {
  official: 'Offisielt program',
  subprogram: 'Delprogram',
  local: 'Lokal tilpasning',
  custom: 'Egendefinert',
  training: 'Trening',
};

export const SCOPE_LABELS: Record<ProgramScope, string> = {
  initial: 'Innledende delprogram',
  main: 'Hovedskyting',
  complete: 'Komplett mesterskapsprogram',
};

const SRC = {
  book2026: { title: 'Skytterboka 2026', url: 'https://embed-rech-01.dialog.cm/dfs.no/docs/skytterboka_2026', section: null },
  book2027: { title: 'Skytterboka 2027, revisjon 1 (Det Frivillige Skyttervesen)', url: 'https://skytterboka.dfs.no', section: null },
  book2019: { title: 'Skytterboka 2019–2020 (historisk referanse)', url: null, section: null },
  megalink: {
    title: 'Megalink: 35-skudd med avsluttende Ola Five hurtigserie',
    url: 'https://download.megalink.no/php/download_doc.php?file=DFS-35_skudd_med_Ola_Five.pdf',
    section: null,
  },
  ls2026: {
    title: 'DFS: Info til alle skyttere LS innendørs 2026',
    url: 'https://dfs.no/landsskytterstevnet-innendoers/article/info-til-alle-skyttere-ls-innendoers-2026',
    section: null,
  },
  orskog: {
    title: 'Ørskog Skyttarlag: Haustminiatyr 2026',
    url: 'https://www.mittdfs.no/hovedside/Skytterlagssider/morekretsen/sunnmor/orskog/arrangementer/2026/haustminiatyr-orskog/',
    section: null,
  },
} satisfies Record<string, SourceRef>;

const section = (s: SourceRef, sec: string): SourceRef => ({ ...s, section: sec });

const L = (t: number | null = null): SeriesSpec => ({ shots: 5, position: 'Liggende', timeSeconds: t });
const K = (t: number | null = null): SeriesSpec => ({ shots: 5, position: 'Kne', timeSeconds: t });
const S = (t: number | null = null): SeriesSpec => ({ shots: 5, position: 'Stående', timeSeconds: t });
const ten = (position: string, t: number | null): SeriesSpec => ({ shots: 10, position, timeSeconds: t });

/* ---------- Historical 2026 editions (not offered; kept so earlier references resolve unchanged) ---------- */

/** 15 m alternativ 1 by class group. Layout taken from the 2019–2020 rulebook; current text not read. */
const VARIANTS_15M_35: ClassVariant[] = [
  {
    key: 'kl3-5', label: 'Klasse 3–5, eldre junior', classes: ['klasse_3', 'klasse_4', 'klasse_5', 'eldre_junior'],
    omgang: { shots: 10, fixedTimeSeconds: 75 }, series: [L(120), S(180), K(120), ten('3S+3K+4L', 180)], note: null,
  },
  {
    key: 'kl2', label: 'Klasse 2, V55', classes: ['klasse_2', 'veteran_55'],
    omgang: { shots: 10, fixedTimeSeconds: 75 }, series: [L(120), K(180), L(120), ten('6K+4L', 180)], note: null,
  },
  {
    key: 'junior', label: 'Junior', classes: ['junior'],
    omgang: { shots: 10, fixedTimeSeconds: 120 }, series: [L(120), K(180), L(120), ten('6K+4L', 180)], note: null,
  },
  {
    key: 'rek', label: 'Rekrutt, eldre rekrutt, V65', classes: ['rekrutt', 'eldre_rekrutt', 'veteran_65'],
    omgang: { shots: 10, fixedTimeSeconds: 120 }, series: [L(120), L(180), L(120), ten('Liggende', 180)], note: null,
  },
  {
    key: 'v73', label: 'V73', classes: ['veteran_73'],
    omgang: { shots: 10, fixedTimeSeconds: 180 }, series: [L(120), L(180), L(120), ten('Liggende', 180)], note: null,
  },
  {
    key: 'no-omgang', label: 'Nybegynner ung, klasse 1, åpen klasse', classes: ['nybegynner_ung', 'klasse_1', 'aapen_klasse'],
    omgang: null, series: null,
    note: 'Skyter ikke omgang. Klasse 1 kan skyte omgang på åpne stevner, men premieres på 25 skudd.',
  },
];

const VARIANTS_BANE_35: ClassVariant[] = [
  {
    key: 'kl3-5', label: 'Klasse 3–5, eldre junior', classes: ['klasse_3', 'klasse_4', 'klasse_5', 'eldre_junior'],
    omgang: { shots: 10, fixedTimeSeconds: 75 }, series: [L(), S(), K(), ten('3S+3K+4L', null)], note: 'Serietider per avstand er ikke bekreftet.',
  },
  {
    key: 'kl2', label: 'Klasse 2, V55', classes: ['klasse_2', 'veteran_55'],
    omgang: { shots: 10, fixedTimeSeconds: 75 }, series: [L(), K(), L(), ten('6K+4L', null)], note: 'Omgangstid for klasse 2/V55 er ikke bekreftet.',
  },
  {
    key: 'ungdom', label: 'Rekrutt, eldre rekrutt, junior, V65', classes: ['rekrutt', 'eldre_rekrutt', 'junior', 'veteran_65'],
    omgang: { shots: 10, fixedTimeSeconds: 120 }, series: null, note: null,
  },
  { key: 'v73', label: 'V73', classes: ['veteran_73'], omgang: { shots: 10, fixedTimeSeconds: 180 }, series: null, note: null },
  {
    key: 'no-omgang', label: 'Klasse 1, jeger, HK416', classes: ['klasse_1', 'jegerklassen', 'hk416_alle'],
    omgang: null, series: [L(), L(), L(), ten('Liggende', null)], note: 'Ingen premieomgang.',
  },
];

const HISTORICAL_NOTE =
  'Historisk 2026-definisjon. Klassevarianter og tider bygger på Skytterboka 2019–2020 og er erstattet av Skytterboka 2027.';

interface FamilySpec {
  familyId: string;
  name: string;
  level: ProgramLevel;
  distances: number[];
  description: string;
  programShots: number;
  milestones: ProgramMilestone[];
  omgang: OmgangSpec | null;
  mainLabel: string;
  classVariants: ClassVariant[];
  chapter: string;
  verification2026: Verification;
  uncertainty: string[];
}

const M15: ProgramMilestone = { key: '15', label: '15-skudd', shots: 15 };
const M25: ProgramMilestone = { key: '25', label: '25-skudd', shots: 25 };

const FAMILIES_2026: FamilySpec[] = [
  {
    familyId: '15m-35', name: '15 m – 35 skudd (2026)', level: 'official', distances: [15],
    description: '25 skudd hovedskyting pluss 10 skudd omgang. 15-skudd og 25-skudd er delresultater.',
    programShots: 25, milestones: [M15, M25], omgang: { shots: 10, fixedTimeSeconds: 75 }, mainLabel: '35-skudd',
    classVariants: VARIANTS_15M_35, chapter: '11.130 Skyteprogram 15 meter', verification2026: 'partially_verified',
    uncertainty: [HISTORICAL_NOTE, 'Uten valgt klasse brukes omgang 10 skudd på 75 s.'],
  },
  {
    familyId: '15m-25', name: '15 m – 25 skudd (2026)', level: 'official', distances: [15],
    description: '25 konkurranseskudd uten omgang, med 15-skudd som delresultat.',
    programShots: 25, milestones: [M15], omgang: null, mainLabel: '25-skudd',
    classVariants: [], chapter: '11.130 Skyteprogram 15 meter', verification2026: 'partially_verified',
    uncertainty: [HISTORICAL_NOTE],
  },
  {
    familyId: '15m-15', name: '15 m – 15 skudd (2026)', level: 'subprogram', distances: [15],
    description: 'Bare 15-skudd.',
    programShots: 15, milestones: [], omgang: null, mainLabel: '15-skudd',
    classVariants: [], chapter: '11.130 Skyteprogram 15 meter', verification2026: 'partially_verified',
    uncertainty: [HISTORICAL_NOTE],
  },
  {
    familyId: 'bane-35', name: 'Bane – 35 skudd (2026)', level: 'official', distances: [100, 200, 300],
    description: '25 skudd pluss 10 skudd omgang (ferdigstilling).',
    programShots: 25, milestones: [M15, M25], omgang: { shots: 10, fixedTimeSeconds: 75 }, mainLabel: '35-skudd',
    classVariants: VARIANTS_BANE_35, chapter: '11.110 Mesterskapsprogram baneskyting', verification2026: 'needs_confirmation',
    uncertainty: [HISTORICAL_NOTE],
  },
  {
    familyId: 'bane-25', name: 'Bane – 25 skudd (2026)', level: 'official', distances: [100, 200, 300],
    description: '25 skudd uten omgang, med 15-skudd som delresultat.',
    programShots: 25, milestones: [M15], omgang: null, mainLabel: '25-skudd',
    classVariants: [], chapter: '11.110 Mesterskapsprogram baneskyting', verification2026: 'needs_confirmation',
    uncertainty: [HISTORICAL_NOTE],
  },
  {
    familyId: 'bane-15', name: 'Bane – 15 skudd (2026)', level: 'subprogram', distances: [100, 200, 300],
    description: 'Bare 15-skudd.',
    programShots: 15, milestones: [], omgang: null, mainLabel: '15-skudd',
    classVariants: [], chapter: '11.110 Mesterskapsprogram baneskyting', verification2026: 'needs_confirmation',
    uncertainty: [HISTORICAL_NOTE],
  },
];

const v2026 = RULE_VERSIONS[0];
const v2027 = RULE_VERSIONS[1];

function edition2026(f: FamilySpec): ProgramDefinition {
  return {
    id: f.familyId,
    familyId: f.familyId,
    name: f.name,
    kind: 'competition',
    level: f.level,
    discipline: 'bane',
    distances: f.distances,
    ruleVersion: '2026',
    validFrom: v2026.validFrom,
    validTo: v2026.validTo,
    description: f.description,
    programShots: f.programShots,
    milestones: f.milestones,
    omgang: f.omgang,
    mainLabel: f.mainLabel,
    classes: null,
    classVariants: f.classVariants,
    requiresClass: false,
    selectable: false,
    alternative: null,
    table: null,
    seriesMayBeSplit: false,
    defaultExtras: [],
    basedOn: null,
    sources: [section(SRC.book2026, f.chapter), SRC.book2019, ...(f.distances.includes(15) ? [SRC.megalink] : [])],
    verification: f.verification2026,
    timeVerification: 'needs_confirmation',
    uncertainty: f.uncertainty,
    source: `${SRC.book2026.title}, kap. ${f.chapter} – historisk`,
  };
}

/* ---------- Skytterboka 2027, revisjon 1 ---------- */

const TIME_NOTE =
  'Ordinære tider fra Skytterboka 2027 rev. 1 er fastsatt maksimaltid per serie, ikke faktisk brukt tid. Særregler for tid brukes aldri automatisk.';

const SIGHTER_TIME_SECONDS = 180;
const SERIES_TIMES: Record<ProgramTable['key'], [number, number, number, number]> = {
  'innendors-alt1': [120, 180, 120, 180],
  'innendors-alt2': [120, 180, 120, 240],
  'bane-100': [120, 180, 120, 180],
  'bane-200-300': [120, 180, 120, 180],
};
/** Final time by class code; every other class with a final has 75 s (same in all four tables). */
const FINAL_TIME_BY_CLASS: Record<string, number> = { rekrutt: 120, eldre_rekrutt: 120, junior: 120, veteran_65: 120, veteran_73: 180 };
const DEFAULT_FINAL_TIME = 75;

export function finalTimeFor(row: TableRow): number | null {
  if (!row.final) return null;
  return FINAL_TIME_BY_CLASS[row.classes[0]] ?? DEFAULT_FINAL_TIME;
}

const rule = (key: string, text: string): SpecialTimeRule => ({ key, text, verification: 'partially_verified' });
const RULE_MANUAL = rule('manuelle-skiver', 'Manuelle skiver: før første tellende serie 3 skudd på 60 s pluss 2 enkeltskudd à 60 s.');
const RULE_SINGLE_SHOT = rule('enkeltskudd', 'Enkeltskuddsvåpen på 15 og 100 m: +60 s per serie (ikke prøveskudd).');
const RULE_PAPP = rule('papp', 'Utendørs på papp: før grunnlag og omgang 3 enkeltskudd à 60 s.');
const SPECIAL_RULES: Record<ProgramTable['key'], SpecialTimeRule[]> = {
  'innendors-alt1': [RULE_SINGLE_SHOT, RULE_MANUAL],
  'innendors-alt2': [rule('alt2-s4-delt', 'Serie 4 kan alternativt skytes som 180 s + 120 s; delene regnes sammen.'), RULE_SINGLE_SHOT, RULE_MANUAL],
  'bane-100': [
    RULE_SINGLE_SHOT,
    RULE_MANUAL,
    RULE_PAPP,
    rule('skivetrekk-100', '100 m med skivetrekk: prøveskudd før grunnlag og sammenhengende omgang kan være 3 skudd på 90 s.'),
  ],
  'bane-200-300': [
    RULE_MANUAL,
    RULE_PAPP,
    rule('ls-hk416', 'Landsskytterstevnet 200/300 m: HK416 har 300 s på første prøveskuddserie.'),
    rule('ls-kl3-5', 'Landsskytterstevnet 200/300 m: klasse 3–5 har 60 s på prøveskudd før omgang.'),
  ],
};
const SIGHTER_NOTES: Record<ProgramTable['key'], string> = {
  'innendors-alt1': 'Fritt antall prøveskudd på 180 s før serie 1.',
  'innendors-alt2': 'Fritt antall prøveskudd på 180 s før serie 1.',
  'bane-100': 'Fritt antall prøveskudd på 180 s før serie 1, før serie 4 og før finale for klasser med finale.',
  'bane-200-300': 'Fritt antall prøveskudd på 180 s før serie 1, før serie 4 og før finale for klasser med finale.',
};

function variantFromRow(r: TableRow, times: readonly number[]): ClassVariant {
  const finalTime = finalTimeFor(r);
  return {
    key: r.label.toLowerCase().replace(/[^a-z0-9æøå]/g, ''),
    label: r.label,
    classes: r.classes,
    series: r.series.map((n, i) => ({ shots: segmentShots(n), position: n, timeSeconds: times[i], verification: 'verified', timeVerification: 'verified' })),
    omgang: r.final ? { shots: segmentShots(r.final), fixedTimeSeconds: finalTime, verification: 'verified', timeVerification: 'verified' } : null,
    finalNotation: r.final,
    note: r.final ? null : 'Klassen har ingen ordinær finale i denne tabellen.',
    verification: 'verified',
    timeVerification: 'verified',
  };
}

/** Copies a class row with its times marked with another status (local programs). */
function withTimeStatus(v: ClassVariant, status: Verification): ClassVariant {
  return {
    ...v,
    timeVerification: status,
    series: v.series?.map((s) => ({ ...s, timeVerification: status })) ?? null,
    omgang: v.omgang ? { ...v.omgang, timeVerification: status } : null,
  };
}

export interface VerificationStatus {
  layout: Verification;
  time: Verification;
}

/**
 * Status for a program, a class row, or one series/final within it; the most specific level wins.
 * A time that is not set is never reported as verified.
 */
export function verificationFor(program: ProgramDefinition, classKey?: string | null, part?: number | 'omgang'): VerificationStatus {
  const variant = classKey ? program.classVariants.find((v) => v.classes.includes(classKey)) ?? null : null;
  const layout = variant?.verification ?? program.verification;
  const time = variant?.timeVerification ?? program.timeVerification;
  if (part === undefined) return { layout, time };
  const spec = part === 'omgang' ? (variant ? variant.omgang : program.omgang) : variant?.series?.[part] ?? null;
  if (!spec) return { layout: 'needs_confirmation', time: 'needs_confirmation' };
  const value = 'timeSeconds' in spec ? spec.timeSeconds : spec.fixedTimeSeconds;
  return {
    layout: spec.verification ?? layout,
    time: value === null ? 'needs_confirmation' : spec.timeVerification ?? time,
  };
}

interface Spec2027 {
  table: ProgramTable;
  familyId: string;
  name: string;
  alternative: string | null;
  seriesMayBeSplit?: boolean;
  description: string;
  uncertainty: string[];
}

function edition2027(s: Spec2027): ProgramDefinition {
  const ref: ProgramTableRef = {
    tableId: s.table.tableId,
    title: s.table.title,
    printedPage: s.table.printedPage,
    pdfPage: s.table.printedPage + 5,
    revision: v2027.revision!,
  };
  const chapter = `${ref.tableId} ${s.table.title}, s. ${ref.printedPage}`;
  return {
    id: `${s.familyId}@2027`,
    familyId: s.familyId,
    name: s.name,
    kind: 'competition',
    level: 'official',
    discipline: 'bane',
    distances: s.table.distances,
    ruleVersion: '2027',
    validFrom: v2027.validFrom,
    validTo: v2027.validTo,
    description: s.description,
    programShots: 25,
    milestones: [M15, { key: '10', label: '10-skudd (grunnlag)', shots: 25, fromShots: 15 }, M25],
    omgang: { shots: 10, fixedTimeSeconds: null },
    mainLabel: '35-skudd',
    classes: s.table.rows.flatMap((r) => r.classes),
    classVariants: s.table.rows.map((r) => variantFromRow(r, SERIES_TIMES[s.table.key])),
    requiresClass: true,
    selectable: true,
    alternative: s.alternative,
    table: ref,
    seriesMayBeSplit: s.seriesMayBeSplit ?? false,
    defaultExtras: [],
    basedOn: null,
    sources: [section(SRC.book2027, chapter)],
    verification: 'verified',
    timeVerification: 'verified',
    sighterTimeSeconds: SIGHTER_TIME_SECONDS,
    sighterNote: SIGHTER_NOTES[s.table.key],
    specialTimeRules: SPECIAL_RULES[s.table.key],
    uncertainty: [TIME_NOTE, ...s.uncertainty],
    source: `Skytterboka 2027 rev. 1, tabell ${chapter} – klassefordeling, serieoppsett og ordinære tider verifisert`,
  };
}

const table = (key: ProgramTable['key']) => TABLES_2027.find((t) => t.key === key)!;

const INDOOR_ALT1 = edition2027({
  table: table('innendors-alt1'), familyId: '15m-alt1', name: '15 m innendørs – alternativ 1', alternative: 'Alternativ 1',
  description: '25 skudd hovedskyting og 10 skudd finale for klasser med finale. Brukes ved landsdelskretsmesterskap innendørs.',
  uncertainty: ['HK416 står ikke i innendørstabellen og har ingen offisiell innendørsvariant.'],
});

const INDOOR_ALT2 = edition2027({
  table: table('innendors-alt2'), familyId: '15m-alt2', name: '15 m innendørs – alternativ 2', alternative: 'Alternativ 2', seriesMayBeSplit: true,
  description: 'Eget serieoppsett der serie 4 har to segmenter (5+5). Serie 4 kan stå som to serier i kilden; de regnes sammen.',
  uncertainty: ['HK416 står ikke i innendørstabellen og har ingen offisiell innendørsvariant.'],
});

const BANE_100 = edition2027({
  table: table('bane-100'), familyId: 'bane-100', name: 'Bane 100 m', alternative: null,
  description: 'Mesterskapsprogram på 100 m med egen klassefordeling.',
  uncertainty: ['Prøveskuddgrupper mellom programdelene vises separat og teller aldri.'],
});

const BANE_200_300 = edition2027({
  table: table('bane-200-300'), familyId: 'bane-200-300', name: 'Bane 200 og 300 m', alternative: null,
  description: 'Mesterskapsprogram på 200 og 300 m. Samme programdefinisjon for begge avstander.',
  uncertainty: [
    'Åpen klasse kan skyte omgang på åpne stevner, men premieres på 25-skuddsresultatet. Velg «Omgang – Åpen klasse» som tilleggskonkurranse.',
    'Landsskytterstevnets særregler for prøveskudd er ikke en del av denne definisjonen.',
  ],
});

const FREE: ProgramDefinition = {
  id: 'free', familyId: 'free', name: 'Fritt oppsett / trening', kind: 'training', level: 'training', discipline: 'any',
  distances: [], ruleVersion: null, validFrom: null, validTo: null,
  description: 'Alle tellende serier inngår. Ingen delresultater.',
  programShots: null, milestones: [], omgang: null, mainLabel: 'Resultat', classes: null, classVariants: [],
  requiresClass: false, selectable: true, alternative: null, table: null, seriesMayBeSplit: false,
  defaultExtras: [], basedOn: null, sources: [], verification: 'verified', timeVerification: 'verified', uncertainty: [],
  source: 'Ingen programdefinisjon',
};

const ORSKOG_2026: ProgramDefinition = {
  ...INDOOR_ALT1,
  id: 'orskog-haustminiatyr-2026',
  familyId: 'orskog-haustminiatyr',
  name: 'Ørskog Haustminiatyr 2026 – alt. 1 + Ola Five',
  level: 'local',
  // Kept for saved results and history; not offered for new imports.
  selectable: false,
  alternative: 'Lokal: Ørskog Haustminiatyr',
  validFrom: '2026-11-10',
  validTo: '2026-11-14',
  description: '«35-skudds utandørsprogram med Ola Five til slutt» (innbydelsen). Bygger på 15 m alternativ 1.',
  defaultExtras: ['ola-five'],
  basedOn: '15m-alt1@2027',
  classVariants: INDOOR_ALT1.classVariants.map((v) => withTimeStatus(v, 'partially_verified')),
  timeVerification: 'partially_verified',
  sources: [SRC.orskog, SRC.megalink, ...INDOOR_ALT1.sources],
  verification: 'partially_verified',
  uncertainty: [
    'Innbydelsen bekrefter 35 skudd + Ola Five, men beskriver ikke serier, tider eller klasser.',
    '«Utandørsprogram» tyder på baneprogrammets stillinger – ikke bekreftet.',
    'Tidene er arvet fra 15 m alternativ 1; innbydelsen bekrefter ikke lokale tider.',
  ],
  source: 'Innbydelse Ørskog Skyttarlag – delvis verifisert',
};

export const PROGRAM_CATALOG: ProgramDefinition[] = [
  FREE,
  INDOOR_ALT1,
  INDOOR_ALT2,
  BANE_100,
  BANE_200_300,
  ORSKOG_2026,
  ...FAMILIES_2026.map(edition2026),
];

export const CUSTOM_PROGRAM_ID = 'custom';

export const EXTRA_CATALOG: ExtraDefinition[] = [
  {
    id: 'ola-five',
    name: 'Ola Five',
    maxShots: 5,
    maxTimeSeconds: 60,
    sighters: false,
    ranking: ['points', 'time'],
    rankingText: 'Poeng, deretter faktisk brukt tid (50 poeng på 35 s slår 49 poeng på 15 s).',
    excludedClasses: ['nybegynner_ung'],
    onlyClasses: null,
    distances: null,
    labelPattern: 'ola\\s*five',
    sources: [SRC.ls2026, SRC.megalink],
    verification: 'partially_verified',
    uncertainty: [
      'Selvstendig tilleggskonkurranse, ikke en del av DFS-mesterskapsprogrammet. Ikke verifisert mot Skytterboka 2027.',
      '5 skudd / 1 minutt / ingen prøveskudd er hentet fra DFS-info for LS innendørs og regelhåndboka for LS inne.',
      'Lokale stevner kan avvike – registrer avvik som lokal tilpasning.',
    ],
  },
  {
    id: 'aapen-omgang',
    name: 'Omgang – Åpen klasse',
    maxShots: 10,
    maxTimeSeconds: null,
    sighters: false,
    ranking: [],
    rankingText: 'Inngår ikke i ordinær premiering; Åpen klasse premieres på 25-skuddsresultatet.',
    excludedClasses: [],
    onlyClasses: ['aapen_klasse'],
    distances: [200, 300],
    labelPattern: 'omgang',
    sources: [section(SRC.book2027, '11.110.a Bane 200 og 300 m, s. 117')],
    verification: 'partially_verified',
    uncertainty: ['Tabellen sier at Åpen kan skyte omgang ved åpne stevner. Antall skudd og tid er ikke oppgitt – 10 skudd er antatt.'],
  },
];

export const QUICK_PICKS: QuickPick[] = [
  { id: 'alt1-main', label: '15 m alt. 1 – hovedskyting', programId: INDOOR_ALT1.id, scope: 'main', extras: [] },
  { id: 'alt1-complete', label: '15 m alt. 1 – komplett', programId: INDOOR_ALT1.id, scope: 'complete', extras: [] },
  { id: 'alt2-main', label: '15 m alt. 2 – hovedskyting', programId: INDOOR_ALT2.id, scope: 'main', extras: [] },
  { id: 'alt2-complete', label: '15 m alt. 2 – komplett', programId: INDOOR_ALT2.id, scope: 'complete', extras: [] },
  { id: 'alt1-complete-ola', label: '15 m alt. 1 – komplett + Ola Five', programId: INDOOR_ALT1.id, scope: 'complete', extras: ['ola-five'] },
  { id: 'bane-main', label: 'Bane – hovedskyting', programId: 'bane', scope: 'main', extras: [] },
  { id: 'bane-complete', label: 'Bane – komplett', programId: 'bane', scope: 'complete', extras: [] },
  { id: 'free', label: 'Fritt / trening', programId: 'free', scope: 'complete', extras: [] },
];

export const DISTANCES = [15, 100, 200, 300];

export function findCatalogProgram(id: string): ProgramDefinition | null {
  return PROGRAM_CATALOG.find((p) => p.id === id) ?? null;
}

export function findExtra(id: string): ExtraDefinition | null {
  return EXTRA_CATALOG.find((x) => x.id === id) ?? null;
}

/** Rule version whose validity period contains the date; null when the date is missing or unknown. */
export function ruleVersionForDate(date: string | null | undefined): RuleVersion | null {
  const day = (date ?? '').match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (!day) return null;
  return RULE_VERSIONS.find((r) => day >= r.validFrom && (r.validTo === null || day <= r.validTo))?.version ?? null;
}

export interface CatalogFilter {
  distanceM: number | null;
  classKey: string | null;
}

/** Selectable programs of the active rule set for a distance and class. Training and custom are offered elsewhere. */
export function programsFor(filter: CatalogFilter): ProgramDefinition[] {
  return PROGRAM_CATALOG.filter((p) => {
    if (!p.selectable || p.level === 'training') return false;
    if (filter.distanceM !== null && p.distances.length > 0 && !p.distances.includes(filter.distanceM)) return false;
    return !filter.classKey || !p.classes || p.classes.includes(filter.classKey);
  });
}

/** Official 2027 table program for a bane distance. */
export function baneProgramFor(distanceM: number): ProgramDefinition | null {
  return PROGRAM_CATALOG.find((p) => p.level === 'official' && p.selectable && p.distances.includes(distanceM) && !p.distances.includes(15)) ?? null;
}

export function variantFor(program: ProgramDefinition, classKey: string | null | undefined): ClassVariant | null {
  if (!classKey) return null;
  return program.classVariants.find((v) => v.classes.includes(classKey)) ?? null;
}

/** Classes listed in a program's table, in table order. */
export function classesIn(program: ProgramDefinition): { classKey: string; label: string }[] {
  return program.classVariants.flatMap((v) => v.classes.map((classKey) => ({ classKey, label: v.label })));
}

export function extrasFor(classKey: string | null | undefined, distanceM: number | null = null): ExtraDefinition[] {
  return EXTRA_CATALOG.filter((x) => {
    if (classKey && x.excludedClasses.includes(classKey)) return false;
    if (x.onlyClasses && (!classKey || !x.onlyClasses.includes(classKey))) return false;
    return !x.distances || distanceM === null || x.distances.includes(distanceM);
  });
}

export interface ResolvedQuickPick {
  pick: QuickPick;
  programId: string;
  distanceM: number | null;
}

/** Quick picks that make sense for the class: no table row, no duplicate "main" without a final, no excluded extras. */
export function quickPicksFor(classKey: string | null, distanceM: number | null): ResolvedQuickPick[] {
  return QUICK_PICKS.flatMap((pick): ResolvedQuickPick[] => {
    if (pick.programId === 'free') return [{ pick, programId: 'free', distanceM }];
    const candidates =
      pick.programId === 'bane'
        ? [distanceM, 100, 200, 300].flatMap((d) => (d && d !== 15 ? [{ p: baneProgramFor(d), d }] : []))
        : [{ p: findCatalogProgram(pick.programId), d: 15 }];
    const hit = candidates.find((c) => c.p && (!classKey || variantFor(c.p, classKey)));
    if (!hit?.p) return [];
    const variant = variantFor(hit.p, classKey);
    if (variant && !variant.omgang && pick.scope === 'main') return [];
    const allowed = new Set(extrasFor(classKey, hit.d).map((x) => x.id));
    if (!pick.extras.every((x) => allowed.has(x))) return [];
    return [{ pick, programId: hit.p.id, distanceM: hit.d }];
  });
}

/** V75 is stored under the existing code veteran_73. */
export function classDisplayName(c: { class_key: string; class_name: string }): string {
  return c.class_key === 'veteran_73' ? 'V75' : c.class_name;
}

/** Matches read class text such as "Klasse 2" or "V55" against the app's class list. Suggestion only. */
export function matchClassKey(text: string | null | undefined, classes: { class_key: string; class_name: string }[]): string | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9æøå]/g, '');
  const t = norm(text ?? '');
  if (!t) return null;
  const aliases: Record<string, string> = {
    '1': 'klasse_1', '2': 'klasse_2', '3': 'klasse_3', '4': 'klasse_4', '5': 'klasse_5',
    kl1: 'klasse_1', kl2: 'klasse_2', kl3: 'klasse_3', kl4: 'klasse_4', kl5: 'klasse_5',
    v55: 'veteran_55', v65: 'veteran_65', v75: 'veteran_73', v73: 'veteran_73',
    ej: 'eldre_junior', er: 'eldre_rekrutt', j: 'junior', r: 'rekrutt', nu: 'nybegynner_ung',
    sk1: 'skytterklasse_1', sk2: 'skytterklasse_2', jeger: 'jegerklassen', hk416: 'hk416_alle',
    kikkert: 'kikkertklassen', åpen: 'aapen_klasse', aapen: 'aapen_klasse',
  };
  const alias = aliases[t];
  if (alias && classes.some((c) => c.class_key === alias)) return alias;
  return classes.find((c) => norm(c.class_name) === t || norm(c.class_key) === t)?.class_key ?? null;
}

export function customProgram(spec: CustomProgramSpec): ProgramDefinition {
  const milestones = [...new Set(spec.milestones)]
    .filter((n) => n > 0 && n < spec.programShots)
    .sort((a, b) => a - b)
    .map((n) => ({ key: String(n), label: `${n}-skudd`, shots: n }));
  const omgang = spec.omgangShots ? { shots: spec.omgangShots, fixedTimeSeconds: spec.omgangTimeSeconds } : null;
  if (omgang) milestones.push({ key: String(spec.programShots), label: `${spec.programShots}-skudd`, shots: spec.programShots });
  const total = spec.programShots + (omgang?.shots ?? 0);
  return {
    ...FREE,
    id: CUSTOM_PROGRAM_ID,
    familyId: CUSTOM_PROGRAM_ID,
    name: spec.name.trim() || 'Egendefinert program',
    kind: 'competition',
    level: 'custom',
    description: 'Oppsett lagt inn av deg.',
    programShots: spec.programShots,
    milestones,
    omgang,
    mainLabel: `${total}-skudd`,
    verification: 'needs_confirmation',
    timeVerification: 'needs_confirmation',
    uncertainty: ['Egendefinert oppsett – ikke kontrollert mot regelverket.'],
    source: 'Egendefinert av deg',
  };
}

export interface RankEntry {
  id: string;
  sum: number;
  innerTens: number;
  actualTimeSeconds: number | null;
}

/** Ranks entries by the extra's documented order. Entries tied on points without a known time share the rank. */
export function rankExtra(def: ExtraDefinition, entries: RankEntry[]): (RankEntry & { rank: number; timeMissing: boolean })[] {
  const cmp = (a: RankEntry, b: RankEntry) => {
    for (const k of def.ranking) {
      if (k === 'points' && a.sum !== b.sum) return b.sum - a.sum;
      if (k === 'innerTens' && a.innerTens !== b.innerTens) return b.innerTens - a.innerTens;
      if (k === 'time' && a.actualTimeSeconds !== null && b.actualTimeSeconds !== null && a.actualTimeSeconds !== b.actualTimeSeconds) {
        return a.actualTimeSeconds - b.actualTimeSeconds;
      }
    }
    return 0;
  };
  const sorted = [...entries].sort(cmp);
  return sorted.map((e, i) => {
    const firstEqual = sorted.findIndex((o) => cmp(o, e) === 0);
    return { ...e, rank: (firstEqual === -1 ? i : firstEqual) + 1, timeMissing: def.ranking.includes('time') && e.actualTimeSeconds === null };
  });
}
