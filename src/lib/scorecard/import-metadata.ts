import type { ImportSessionType } from './import-payload';
import type { ScorecardResult } from './types';

/*
 * Prefill for the save step. Read values stay as read; these are suggestions the user can always change.
 * Shooting date, event date, print date and import date are kept apart, and the import date is never used.
 */

export type DateOrigin = 'result' | 'event' | 'printed' | 'session' | 'manual';

export interface DateOption {
  date: string;
  origin: DateOrigin;
  label: string;
}

export interface DateSuggestion {
  /** Prefilled value; empty when the user must enter the date. */
  value: string;
  origin: DateOrigin;
  /** Distinct read dates the user can pick between when they disagree. */
  options: DateOption[];
  conflict: boolean;
  /** Shown under the field; a print date is never called a shooting date. */
  note: string | null;
}

/** Local calendar day from ISO or Norwegian notation; the text is parsed, never converted through a time zone. */
export function calendarDay(text: string | null | undefined): string | null {
  if (!text) return null;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  const day = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : (() => {
    const nor = text.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    return nor ? `${nor[3]}-${nor[2].padStart(2, '0')}-${nor[1].padStart(2, '0')}` : null;
  })();
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  const check = new Date(y, m - 1, d);
  return check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d ? day : null;
}

const LABELS: Record<DateOrigin, string> = {
  result: 'Resultatdato fra kilden',
  event: 'Stevnedato fra kilden',
  printed: 'Utskriftsdato – bare et forslag',
  session: 'Øktens dato',
  manual: 'Fyll inn dato',
};

/**
 * Priority: explicit result date, then an unambiguous event date, then the print date as a suggestion.
 * Without any read date the field stays empty; today's date is never filled in.
 */
export function dateSuggestion(result: ScorecardResult): DateSuggestion {
  const resultDay = calendarDay(result.metadata.date);
  const eventDay = calendarDay(result.details?.eventDate);
  const nameDay = calendarDay(result.details?.eventNameDate);
  const printed = calendarDay(result.details?.printedAt);

  const options: DateOption[] = [];
  const add = (date: string | null, origin: DateOrigin, label = LABELS[origin]) => {
    if (date && !options.some((o) => o.date === date)) options.push({ date, origin, label });
  };
  add(resultDay, 'result');
  add(eventDay, 'event');
  add(nameDay, 'event', 'Dato i arrangementsnavnet');

  const eventUnambiguous = !(eventDay && nameDay && eventDay !== nameDay);
  const conflict = options.length > 1;
  if (resultDay) {
    return { value: resultDay, origin: 'result', options, conflict, note: conflict ? 'Kilden har ulike datoer – velg riktig dato.' : null };
  }
  if ((eventDay || nameDay) && eventUnambiguous) {
    return { value: (eventDay ?? nameDay)!, origin: 'event', options, conflict: false, note: null };
  }
  if (conflict) return { value: '', origin: 'manual', options, conflict: true, note: 'Kilden har ulike datoer – velg riktig dato.' };
  if (printed) {
    return {
      value: printed,
      origin: 'printed',
      options: [{ date: printed, origin: 'printed', label: LABELS.printed }],
      conflict: false,
      note: 'Datoen er hentet fra utskriftstidspunktet og er ikke nødvendigvis skytedatoen. Kontroller den.',
    };
  }
  return { value: '', origin: 'manual', options: [], conflict: false, note: 'Kilden viser ingen dato. Fyll inn skytedatoen.' };
}

/** Documented event name, the session's own name when supplementing, else a default by session type. Never constructed. */
export function defaultTitle(result: ScorecardResult, sessionType: ImportSessionType, sessionTitle?: string | null): string {
  const documented = result.metadata.eventName.trim();
  if (documented) return documented.slice(0, 200);
  if (sessionTitle?.trim()) return sessionTitle.trim().slice(0, 200);
  return sessionType === 'range_match' ? 'Importert banestevne' : 'Importert trening';
}

/** The default title for a type; a title the user typed is never replaced when the type changes. */
export function isDefaultTitle(title: string): boolean {
  return title === 'Importert trening' || title === 'Importert banestevne';
}

export type WeaponOrigin = 'session' | 'ongoing' | 'active_setup' | 'none';

export interface WeaponPreselection {
  weaponId: string;
  origin: WeaponOrigin;
  /** The active setup names a weapon that is no longer in the user's list. */
  activeUnavailable: boolean;
}

/**
 * Session weapon first, then the weapon of an ongoing session, then the active setup. Only weapons in the
 * user's own list are ever preselected; anything else falls back to «Ikke valgt».
 */
export function weaponPreselection(
  weapons: { id: string }[],
  sources: { sessionWeaponId?: string | null; ongoingWeaponId?: string | null; activeWeaponId?: string | null },
): WeaponPreselection {
  const owned = (id: string | null | undefined) => !!id && weapons.some((w) => w.id === id);
  const activeUnavailable = !!sources.activeWeaponId && !owned(sources.activeWeaponId);
  if (owned(sources.sessionWeaponId)) return { weaponId: sources.sessionWeaponId!, origin: 'session', activeUnavailable };
  if (owned(sources.ongoingWeaponId)) return { weaponId: sources.ongoingWeaponId!, origin: 'ongoing', activeUnavailable };
  if (owned(sources.activeWeaponId)) return { weaponId: sources.activeWeaponId!, origin: 'active_setup', activeUnavailable };
  return { weaponId: '', origin: 'none', activeUnavailable };
}

export const WEAPON_ORIGIN_NOTES: Record<WeaponOrigin, string | null> = {
  session: 'Fra økten',
  ongoing: 'Fra pågående økt',
  active_setup: 'Fra aktivt oppsett',
  none: null,
};

/** Save-step fields kept by the page, so a manual choice survives going back to the review and returning. */
export interface SaveDraft {
  sessionType: ImportSessionType;
  title: string;
  sessionDate: string;
  weaponId: string;
  weaponOrigin: WeaponOrigin;
  notes: string;
}

export function initialSaveDraft(result: ScorecardResult, sessionType: ImportSessionType, weapon: WeaponPreselection): SaveDraft {
  return {
    sessionType,
    title: defaultTitle(result, sessionType),
    sessionDate: dateSuggestion(result).value,
    weaponId: weapon.weaponId,
    weaponOrigin: weapon.origin,
    notes: '',
  };
}
