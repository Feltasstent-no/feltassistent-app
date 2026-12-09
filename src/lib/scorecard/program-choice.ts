import { relevantNotes } from './history-view';
import { compareShooterNames } from './name-match';
import { classDisplayName, findCatalogProgram, matchClassKey, SCOPE_LABELS, type ProgramScope } from './program-catalog';
import type { ClassificationInput, ClassifiedScorecard, ProgramConfirmation, SetupSuggestion, SuggestionGap } from './program';
import type { CompletenessSummary } from './result-completeness';
import type { ScorecardResult } from './types';

/*
 * Keeps four things apart in the review step: the ranked suggestions from the reading, an automatic
 * preselection, the program the user confirmed, and real deviations. Pure; display text only.
 */

/** A choice can be confirmed when the program has a layout for the chosen class. */
export function choiceIsComplete(classified: ClassifiedScorecard): boolean {
  return !(classified.program.requiresClass && !classified.variant);
}

export type SaveProgramStatus =
  | { ok: true; confirmation: ProgramConfirmation; text: string }
  | { ok: false; text: string };

/**
 * What «Bekreft og lagre» confirms. One explicit press is enough: a choice already confirmed in the review
 * step is kept, otherwise the program shown on the save screen is confirmed by the save itself. An official
 * table program without a class row is never saved as a confirmed DFS program.
 */
export function saveProgramStatus(classified: ClassifiedScorecard, confirmedInReview: boolean): SaveProgramStatus {
  if (!choiceIsComplete(classified)) {
    return { ok: false, text: 'Velg en DFS-klasse som står i programtabellen, eller velg «Fritt oppsett / trening», før du lagrer.' };
  }
  const official = classified.program.level === 'official' || classified.program.level === 'subprogram';
  const via = confirmedInReview ? 'program_button' : 'save_button';
  return {
    ok: true,
    confirmation: { by: 'user', via, official },
    text: confirmedInReview ? 'Programmet er bekreftet.' : 'Programmet over bekreftes når du trykker «Bekreft og lagre».',
  };
}

export function withProgramConfirmation(classification: ClassificationInput, status: SaveProgramStatus): ClassificationInput {
  return status.ok ? { ...classification, programConfirmation: status.confirmation } : classification;
}

/** Suggestions are shown only until a program is confirmed, best fit first; nothing is filtered by the current choice. */
export function pickerSuggestions(suggestions: SetupSuggestion[], confirmed: boolean): SetupSuggestion[] {
  return confirmed ? [] : suggestions.slice(0, 3);
}

/** The scope in effect; without a class row the program has none yet, so the user's chosen scope counts. */
export function effectiveScope(classification: ClassificationInput, classified: ClassifiedScorecard): ProgramScope {
  return classified.scope ?? classification.scope ?? 'complete';
}

/** True when the current choice is exactly what the suggestion would apply. */
export function choiceMatches(s: SetupSuggestion, classification: ClassificationInput, classified: ClassifiedScorecard): boolean {
  const extras = classification.extras ?? classified.program.defaultExtras;
  return (
    s.programId === classification.programId &&
    s.scope === effectiveScope(classification, classified) &&
    s.extras.length === extras.length &&
    s.extras.every((x) => extras.includes(x)) &&
    (s.classKey === null || s.classKey === (classification.classKey ?? null))
  );
}

/** "15 m · Klasse 2 · Alternativ 1 · Komplett mesterskapsprogram · Ola Five". Only what is chosen is listed. */
export function choiceSummaryParts(
  classified: ClassifiedScorecard,
  classification: ClassificationInput,
  classes: { class_key: string; class_name: string }[],
): string[] {
  const { program, scope, selectedExtras } = classified;
  if (program.level === 'training') return [program.name, ...selectedExtras.map((x) => x.name)];
  const distance = classification.distanceM ?? (program.distances.length === 1 ? program.distances[0] : null);
  const key = classification.classKey ?? null;
  const cls = key ? classDisplayName(classes.find((c) => c.class_key === key) ?? { class_key: key, class_name: key }) : null;
  return [
    distance !== null ? `${distance} m` : null,
    cls,
    program.alternative ?? program.name,
    scope ? SCOPE_LABELS[scope] : null,
    ...selectedExtras.map((x) => x.name),
  ].filter((p): p is string => !!p);
}

/** Rule and extra notes for the chosen class; the history filter is reused so the same note is never handled twice. */
export function choiceNotes(classified: ClassifiedScorecard, classKey: string | null): string[] {
  const notes = [...classified.program.uncertainty, ...classified.selectedExtras.flatMap((x) => x.definition?.uncertainty ?? [])];
  return relevantNotes([...new Set(notes)], classKey);
}

export type ClassOrigin = 'session' | 'read' | 'profile';
export interface ClassPreset {
  classKey: string;
  origin: ClassOrigin;
  /** Visible note when the read class differs from the profile, or the profile was not used. */
  note: string | null;
}

export const CLASS_ORIGIN_LABELS: Record<ClassOrigin, string> = {
  session: 'Fra økten som suppleres',
  read: 'Avlest i kilden',
  profile: 'Fra Min profil',
};

/**
 * The class to preselect, in this order: an explicit choice in the import is kept (no preset), then the class
 * of the session being supplemented, then the class read from the source, then the class in «Min profil».
 * Only classes in the DFS class table are used. A preset never confirms the program.
 */
export function presetClass(o: {
  chosen: string | null;
  session: string | null;
  read: string | null;
  profile: string | null;
  /** The source names another shooter than the profile owner. */
  otherShooter: boolean;
  classes: { class_key: string; class_name: string }[];
}): ClassPreset | null {
  if (o.chosen) return null;
  const known = (k: string | null) => (k && o.classes.some((c) => c.class_key === k) ? k : null);
  const name = (k: string) => classDisplayName(o.classes.find((c) => c.class_key === k) ?? { class_key: k, class_name: k });
  const session = known(o.session);
  const read = known(o.read);
  const profile = known(o.profile);
  if (session) return { classKey: session, origin: 'session', note: read && read !== session ? `Avlest klasse er ${name(read)}; økten har ${name(session)}.` : null };
  if (read) return { classKey: read, origin: 'read', note: profile && profile !== read ? `Avlest klasse (${name(read)}) avviker fra klassen i Min profil (${name(profile)}). Avlest klasse er valgt – kontroller.` : null };
  if (!profile) return null;
  if (o.otherShooter) return null;
  return { classKey: profile, origin: 'profile', note: null };
}

/** {@link presetClass} for a reading: the read class and the shooter name come from the source. */
export function presetClassFor(
  result: ScorecardResult,
  classification: ClassificationInput,
  ctx: { sessionClass: string | null; profileClass: string | null; profileName: string | null; classes: { class_key: string; class_name: string }[] },
): ClassPreset | null {
  const readName = (result.panel?.shooterName || result.metadata.shooterName || '').trim();
  const profileName = (ctx.profileName ?? '').trim();
  return presetClass({
    chosen: classification.classKey ?? null,
    session: ctx.sessionClass,
    read: matchClassKey(result.details?.classField || result.metadata.shooterClass || result.panel?.shooterClass, ctx.classes),
    profile: ctx.profileClass,
    otherShooter: !!readName && !!profileName && compareShooterNames(readName, profileName) === 'different',
    classes: ctx.classes,
  });
}

/** «gravlappen» only when the source really is a paper card; otherwise the neutral «kilden». */
export function sourceNoun(result: Pick<ScorecardResult, 'sourceDetection'>): string {
  if (result.sourceDetection?.id === 'mixed') return 'kildene';
  return result.sourceDetection?.type === 'scorecard' ? 'gravlappen' : 'kilden';
}

/**
 * Where the distance comes from. Read and confirmed come from the source or the user; a program suggestion
 * is never shown as read.
 */
export type DistanceOrigin = 'read' | 'chosen' | 'program' | 'missing';

export function distanceOrigin(result: ScorecardResult, classification: ClassificationInput): { origin: DistanceOrigin; distanceM: number | null } {
  const read = result.metadata.distanceMeters ?? null;
  if (classification.distanceM != null) return { origin: read === classification.distanceM ? 'read' : 'chosen', distanceM: classification.distanceM };
  if (read !== null) return { origin: 'read', distanceM: read };
  const p = findCatalogProgram(classification.programId);
  if (p && p.level !== 'training' && p.distances.length === 1) return { origin: 'program', distanceM: p.distances[0] };
  return { origin: 'missing', distanceM: null };
}

/** Read distance differs from the one the user chose: a real deviation, always kept visible. */
export function distanceDeviation(result: ScorecardResult, classification: ClassificationInput): string | null {
  const read = result.metadata.distanceMeters ?? null;
  const chosen = classification.distanceM ?? null;
  return read !== null && chosen !== null && read !== chosen ? `Avlest avstand er ${read} m, valgt avstand er ${chosen} m.` : null;
}

function gapText(gap: SuggestionGap, noun: string, classification: ClassificationInput): string | null {
  if (gap === 'class') return classification.classKey ? null : `Klassen er ikke avlest eller gjenkjent i ${noun} – velg klasse.`;
  if (gap === 'distance') return classification.distanceM != null ? null : `Avstand er ikke avlest i ${noun} – bekreft avstand.`;
  return `Ingen stillinger i ${noun} – forslagene er vurdert ut fra skuddantall.`;
}

export interface SuggestionNotes {
  /** Missing details that apply to every suggestion, shown once. */
  common: string[];
  /** Missing details that apply to only some suggestions, keyed like the suggestion cards. */
  own: Record<string, string[]>;
}

export const suggestionKey = (s: SetupSuggestion) => `${s.programId}-${s.scope}`;

/** Shared gaps once, the rest per suggestion; a gap the user has filled in (class, distance) is no longer shown. */
export function suggestionNotes(suggestions: SetupSuggestion[], classification: ClassificationInput, noun: string): SuggestionNotes {
  const gaps: SuggestionGap[] = ['class', 'distance', 'positions'];
  const shared = gaps.filter((g) => suggestions.length > 0 && suggestions.every((s) => s.missing.includes(g)));
  const text = (list: SuggestionGap[]) => list.map((g) => gapText(g, noun, classification)).filter((t): t is string => !!t);
  return {
    common: text(shared),
    own: Object.fromEntries(suggestions.map((s) => [suggestionKey(s), text(s.missing.filter((g) => !shared.includes(g)))])),
  };
}

/** The suggestion the current choice came from; the others collapse once it is in use. */
export function chosenSuggestion(suggestions: SetupSuggestion[], classification: ClassificationInput, classified: ClassifiedScorecard): SetupSuggestion | null {
  return suggestions.find((s) => choiceMatches(s, classification, classified)) ?? null;
}

/** Shot line for the compact source status. An unknown total is said to be unknown, never 0. */
export function documentedShotsText(summary: Pick<CompletenessSummary, 'competitionShots' | 'individualShots'>): string {
  const { competitionShots: total, individualShots: shots } = summary;
  if (total === null) return `${shots} individuelle skudd dokumentert. Totalt skuddantall ukjent.`;
  if (shots === total) return `${shots} av ${total} skudd dokumentert`;
  return `${shots} av ${total} skudd dokumentert enkeltvis.`;
}
