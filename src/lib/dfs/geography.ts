import { parse } from 'node-html-parser';
import { cleanText } from './normalize';

/*
 * Krets / samlag / skytterlag from the calendar's filter lists (select#uxGunRegion, select#uxGunTeam).
 * A krets is an option whose value lists several samlag ids; that is the only relation read from the document.
 * Skytterlag get no samlag unless a source states it: relations are never guessed.
 */

export interface DfsKrets {
  name: string;
  samlagIds: string[];
}

export interface DfsSamlag {
  id: string;
  name: string;
  kretsName: string | null;
}

export interface DfsTeam {
  id: string;
  name: string;
  samlagId: string | null;
}

export interface DfsGeography {
  kretser: DfsKrets[];
  samlag: DfsSamlag[];
  teams: DfsTeam[];
}

export const DFS_PERIODS = ['NextSevenDays', 'NextThirtyDays', 'NextSix', 'PrevThree', 'Alle'] as const;
export type DfsPeriod = (typeof DFS_PERIODS)[number];

export const DFS_PERIOD_TEXT: Record<DfsPeriod, string> = {
  NextSevenDays: 'Neste 7 dager',
  NextThirtyDays: 'Neste 30 dager',
  NextSix: 'Neste 6 måneder',
  PrevThree: 'Siste 3 måneder',
  Alle: 'Alle',
};

const ID = /^\d{1,9}$/;

export function parseDfsGeography(html: string): DfsGeography {
  const empty: DfsGeography = { kretser: [], samlag: [], teams: [] };
  if (typeof html !== 'string' || !html.trim()) return empty;
  const root = parse(html, { comment: false });
  const kretser: DfsKrets[] = [];
  const samlagNames = new Map<string, string>();
  for (const opt of root.querySelectorAll('select#uxGunRegion option')) {
    const value = (opt.getAttribute('value') ?? '').trim();
    const name = cleanText(opt.text);
    if (!name || !value) continue;
    const ids = value.split(',').map((v) => v.trim());
    if (!ids.every((v) => ID.test(v))) continue;
    if (ids.length > 1) kretser.push({ name, samlagIds: ids });
    else samlagNames.set(ids[0], name);
  }
  const samlag: DfsSamlag[] = [...samlagNames].map(([id, name]) => {
    const owners = kretser.filter((k) => k.samlagIds.includes(id));
    return { id, name, kretsName: owners.length === 1 ? owners[0].name : null };
  });
  const teams: DfsTeam[] = [];
  for (const opt of root.querySelectorAll('select#uxGunTeam option')) {
    const id = (opt.getAttribute('value') ?? '').trim();
    const name = cleanText(opt.text);
    if (name && ID.test(id) && !teams.some((t) => t.id === id)) teams.push({ id, name, samlagId: null });
  }
  return { kretser, samlag, teams };
}

/** Samlag ids for a selection of kretser and/or single samlag; supports several samlag at once. */
export function samlagIdsFor(geo: DfsGeography, selection: { kretsNames?: string[]; samlagIds?: string[] }): string[] {
  const ids = new Set<string>(selection.samlagIds ?? []);
  for (const k of geo.kretser) if (selection.kretsNames?.includes(k.name)) k.samlagIds.forEach((id) => ids.add(id));
  return [...ids];
}

export const DFS_CALENDAR_PATH = '/hovedside/aktuelt-na/arrangementskalender/';

export const DFS_CALENDAR_HOST = 'mittdfs.no';
export const DFS_DEFAULT_PERIOD: DfsPeriod = 'NextThirtyDays';

/**
 * Pure builder for the documented calendar address (P3-A.4 §8). Makes no request. includeLocal and a are sent with
 * the documented values only; their meaning is not interpreted. Without at least one valid samlag id there is no
 * address, so a fetch can never silently become an unlimited one. «Alle» must be passed explicitly.
 */
export function buildDfsCalendarUrl(filters: { samlagIds?: string[]; time?: DfsPeriod }): string | null {
  const ids = [...new Set((filters.samlagIds ?? []).filter((id) => ID.test(id)))];
  if (ids.length === 0) return null;
  const time = filters.time && DFS_PERIODS.includes(filters.time) ? filters.time : DFS_DEFAULT_PERIOD;
  return `https://${DFS_CALENDAR_HOST}${DFS_CALENDAR_PATH}?time=${time}&includeLocal=False&a=False&region=${ids.join('%2c')}`;
}
