import type { ScorecardReadDetails } from './types';

function isoDay(text: string | null): string | null {
  if (!text) return null;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const nor = text.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  return nor ? `${nor[3]}-${nor[2].padStart(2, '0')}-${nor[1].padStart(2, '0')}` : null;
}

export interface DateCheck {
  eventDay: string | null;
  nameDay: string | null;
  printedDay: string | null;
  conflicts: string[];
}

/** The event date and a date in the event name must agree; a later print date is only noted. */
export function checkDates(details: ScorecardReadDetails | null | undefined, metadataDate: string): DateCheck {
  const eventDay = isoDay(details?.eventDate ?? null) ?? isoDay(metadataDate || null);
  const nameDay = isoDay(details?.eventNameDate ?? null);
  const printedDay = isoDay(details?.printedAt ?? null);
  const conflicts: string[] = [];
  if (eventDay && nameDay && eventDay !== nameDay) {
    conflicts.push(`Stevnedato ${eventDay} er ulik datoen i arrangementsnavnet (${nameDay}).`);
  }
  if (eventDay && printedDay && printedDay < eventDay) {
    conflicts.push(`Utskriftstidspunktet (${printedDay}) er før stevnedatoen (${eventDay}).`);
  }
  return { eventDay, nameDay, printedDay, conflicts };
}
