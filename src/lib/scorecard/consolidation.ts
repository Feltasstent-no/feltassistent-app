import { compareShooterNames } from './name-match';
import { normalizeReading, placeKongsbergChain, placeScorecard, seriesSumOf, type LadderStep, type NormalizedReading } from './source-normalization';
import type { ResultCompleteness, ResultSourceDetection, ResultSourceId, ScorecardResult, ScorecardSeries, ScorecardShot } from './types';

/*
 * Combines readings from several images of the same result into one result. Pure; inputs are never
 * changed. Series are linked by kind and series number (or the number implied by original shot
 * numbers, or the printed label) — never by lane or target number alone, and never by file metadata.
 * Overlaps are stored once. Individual shots always win over a sum-only reading of the same series.
 * Accumulated totals are never added up. Disagreements become conflicts the user must resolve, and
 * values the user already confirmed are kept unless the user picks otherwise.
 */

export interface ImageObservation {
  imageId: string;
  /** 1-based order the user added the image in. */
  imageOrder: number;
  /** The reading for the chosen panel. */
  result: ScorecardResult;
}

export interface ConflictOption {
  label: string;
  imageOrders: number[];
}

export interface Conflict {
  id: string;
  title: string;
  options: ConflictOption[];
  /** Set when the conflict does not block saving until the user acts, e.g. a confirmed value. */
  defaultChoice: number | null;
  /** «documentation» conflicts (e.g. direction) never change points, decimals or inner tens. */
  kind?: 'result' | 'documentation';
}

export const UNKNOWN_DIRECTION_LABEL = 'Retning ukjent';

/** Chosen option index per conflict id. */
export type Resolutions = Record<string, number>;

export interface Consolidation {
  result: ScorecardResult;
  conflicts: Conflict[];
  /** Conflicts without a choice; saving is blocked while above zero. */
  unresolved: number;
  warnings: string[];
  notes: string[];
  /** True when the images come from different source types. */
  mixedSource: boolean;
}

interface Candidate {
  series: ScorecardSeries;
  imageId: string;
  imageOrder: number;
}

const norm = (t: string | null | undefined) => (t ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

function labelNumber(label: string): number | null {
  const m = label.match(/(\d{1,3})\s*$/);
  return m ? Number(m[1]) : null;
}

/** Link key for a series, or null when it cannot be linked safely. */
export function seriesKeyOf(s: ScorecardSeries): string | null {
  let n = typeof s.seriesNumber === 'number' && s.seriesNumber > 0 ? s.seriesNumber : labelNumber(s.label);
  if (n === null) {
    const numbers = s.shots.map((x) => x.shotNumber).filter((x): x is number => typeof x === 'number' && x > 0);
    const count = s.expectedShotCount ?? 0;
    if (numbers.length > 0 && count > 0) {
      const block = (x: number) => Math.floor((x - 1) / count) + 1;
      const first = block(Math.min(...numbers));
      if (block(Math.max(...numbers)) === first) n = first;
    }
  }
  if (n !== null) return `${s.kind}:${n}`;
  const label = norm(s.label);
  if (label) return `${s.kind}:label:${label}`;
  return s.kind === 'sighter' ? 'sighter:' : null;
}

const imageLabel = (orders: number[]) => (orders.length === 1 ? `Bilde ${orders[0]}` : `Bilde ${[...orders].sort((a, b) => a - b).join(', ')}`);

function tagSeries(s: ScorecardSeries, imageId: string): ScorecardSeries {
  return {
    ...s,
    sourceImageId: s.sourceImageId ?? imageId,
    shots: s.shots.map((x) => ({ ...x, sourceImageId: x.sourceImageId ?? s.sourceImageId ?? imageId })),
  };
}

function shotSum(s: ScorecardSeries): string {
  return s.shots.map((x) => x.notation.trim()).join(' ');
}

interface ConflictBuilder {
  conflicts: Conflict[];
  resolutions: Resolutions;
}

/** Registers a conflict and returns the chosen index, or null while unresolved. */
function decide(cb: ConflictBuilder, conflict: Conflict): number | null {
  cb.conflicts.push(conflict);
  const chosen = cb.resolutions[conflict.id];
  if (typeof chosen === 'number' && chosen >= 0 && chosen < conflict.options.length) return chosen;
  return conflict.defaultChoice;
}

/** Distinct non-null values, each with the images showing it, in image order. */
function distinctValues<T>(cands: Candidate[], pick: (c: Candidate) => T | null): { value: T; orders: number[] }[] {
  const out: { value: T; orders: number[] }[] = [];
  for (const c of cands) {
    const v = pick(c);
    if (v === null || v === undefined) continue;
    const hit = out.find((o) => o.value === v);
    if (hit) hit.orders.push(c.imageOrder);
    else out.push({ value: v, orders: [c.imageOrder] });
  }
  return out;
}

type Sighting = { shot: ScorecardShot; order: number };

/**
 * Direction for one shot seen in several images with the same value. A known direction fills a missing
 * one (kept traceable to its image); an uncertain one never overrides a certain one; two different
 * documented directions are a conflict.
 */
function mergeDirection(shot: ScorecardShot, items: Sighting[], cb: ConflictBuilder, id: string, title: string): ScorecardShot {
  const known = items.filter((i) => i.shot.direction !== null);
  if (known.length === 0) return shot;
  const certain = known.filter((i) => i.shot.directionUncertain !== true);
  const values: { item: Sighting; orders: number[] }[] = [];
  for (const i of certain.length > 0 ? certain : known) {
    const v = values.find((x) => x.item.shot.direction === i.shot.direction);
    if (v) v.orders.push(i.order);
    else values.push({ item: i, orders: [i.order] });
  }
  let pick = values[0];
  if (values.length > 1) {
    const choice = decide(cb, {
      id,
      title,
      options: [
        ...values.map((v) => ({ label: `Retning ${v.item.shot.direction} (${imageLabel(v.orders)})`, imageOrders: v.orders })),
        { label: UNKNOWN_DIRECTION_LABEL, imageOrders: [] },
      ],
      defaultChoice: null,
      kind: 'documentation',
    });
    if (choice === values.length) return { ...shot, direction: null, directionUncertain: false, directionSourceImageId: null };
    pick = values[choice ?? 0];
  }
  const from = pick.item.shot;
  if (shot.direction === from.direction && (shot.directionUncertain === true) === (from.directionUncertain === true)) return shot;
  return { ...shot, direction: from.direction, directionUncertain: from.directionUncertain, directionSourceImageId: from.sourceImageId ?? null };
}

function mergeGroup(key: string, cands: Candidate[], cb: ConflictBuilder, name: string): ScorecardSeries {
  const withShots = cands.filter((c) => c.series.shots.length > 0);
  const base = withShots[0] ?? cands[0];
  let shots: ScorecardShot[] = base.series.shots;

  if (withShots.length > 1) {
    const allNumbered = withShots.every((c) => c.series.shots.every((x) => typeof x.shotNumber === 'number'));
    if (allNumbered) {
      const byNumber = new Map<number, { shot: ScorecardShot; order: number }[]>();
      for (const c of withShots) {
        for (const shot of c.series.shots) {
          const list = byNumber.get(shot.shotNumber as number) ?? [];
          list.push({ shot, order: c.imageOrder });
          byNumber.set(shot.shotNumber as number, list);
        }
      }
      shots = [];
      for (const num of [...byNumber.keys()].sort((a, b) => a - b)) {
        const list = byNumber.get(num)!;
        const variants: { shot: ScorecardShot; orders: number[] }[] = [];
        for (const item of list) {
          const v = variants.find((x) => x.shot.notation.trim() === item.shot.notation.trim());
          if (v) v.orders.push(item.order);
          else variants.push({ shot: item.shot, orders: [item.order] });
        }
        const directionOf = (v: { shot: ScorecardShot }) =>
          mergeDirection(v.shot, list.filter((i) => i.shot.notation.trim() === v.shot.notation.trim()), cb, `direction:${key}:${num}`, `${name}, skudd ${num}: ulik retning`);
        if (variants.length === 1) {
          shots.push(directionOf(variants[0]));
          continue;
        }
        const choice = decide(cb, {
          id: `shot:${key}:${num}`,
          title: `${name}, skudd ${num}`,
          options: variants.map((v) => ({ label: `«${v.shot.notation.trim()}» (${imageLabel(v.orders)})`, imageOrders: v.orders })),
          defaultChoice: null,
        });
        shots.push(directionOf(variants[choice ?? 0]));
      }
    } else {
      const variants: { cand: Candidate; orders: number[] }[] = [];
      for (const c of withShots) {
        const v = variants.find((x) => shotSum(x.cand.series) === shotSum(c.series));
        if (v) v.orders.push(c.imageOrder);
        else variants.push({ cand: c, orders: [c.imageOrder] });
      }
      if (variants.length > 1) {
        const choice = decide(cb, {
          id: `series:${key}`,
          title: `${name}: bildene viser ulike skudd`,
          options: variants.map((v) => ({ label: `${shotSum(v.cand.series)} (${imageLabel(v.orders)})`, imageOrders: v.orders })),
          defaultChoice: null,
        });
        shots = variants[choice ?? 0].cand.series.shots;
      }
    }
  }

  const pickNumber = (field: 'reportedSum' | 'reportedInnerTens', what: string): number | null => {
    const values = distinctValues(cands, (c) => c.series[field]);
    if (values.length <= 1) return values[0]?.value ?? null;
    const choice = decide(cb, {
      id: `${field}:${key}`,
      title: `${name}: ulik ${what}`,
      options: values.map((v) => ({ label: `${v.value} (${imageLabel(v.orders)})`, imageOrders: v.orders })),
      defaultChoice: null,
    });
    return values[choice ?? 0].value;
  };
  const counts = cands.map((c) => c.series.expectedShotCount).filter((n): n is number => typeof n === 'number');

  return {
    ...base.series,
    expectedShotCount: counts.length > 0 ? Math.max(...counts, shots.length) : shots.length > 0 ? shots.length : null,
    reportedSum: pickNumber('reportedSum', 'seriesum'),
    reportedInnerTens: pickNumber('reportedInnerTens', 'innertiere'),
    shots,
  };
}

function seriesSort(key: string | null): [number, number, string] {
  if (!key) return [2, Number.MAX_SAFE_INTEGER, ''];
  const [kind, rest] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const n = /^\d+$/.test(rest) ? Number(rest) : Number.MAX_SAFE_INTEGER;
  return [kind === 'sighter' ? 0 : 1, n, rest];
}

function sameSeriesValues(a: ScorecardSeries, b: ScorecardSeries): boolean {
  return shotSum(a) === shotSum(b) && a.reportedSum === b.reportedSum && a.reportedInnerTens === b.reportedInnerTens;
}

/**
 * A confirmed series supplemented by an image that documents the same shots: missing sums and directions
 * are filled, known values are kept. Null when the image contradicts the confirmed values.
 */
function supplementConfirmed(mine: ScorecardSeries, img: ScorecardSeries): ScorecardSeries | null {
  const fits = (a: number | null, b: number | null) => a === null || b === null || a === b;
  if (!fits(mine.reportedSum, img.reportedSum) || !fits(mine.reportedInnerTens, img.reportedInnerTens)) return null;
  if (img.shots.length > 0 && mine.shots.length === 0) return null;
  const numbered = img.shots.every((x) => typeof x.shotNumber === 'number') && mine.shots.every((x) => typeof x.shotNumber === 'number');
  if (img.shots.length > 0 && !numbered && shotSum(mine) !== shotSum(img)) return null;
  const twin = (m: ScorecardShot) => (numbered ? img.shots.find((x) => x.shotNumber === m.shotNumber) : undefined);
  for (const s of numbered ? img.shots : []) {
    const m = mine.shots.find((x) => x.shotNumber === s.shotNumber);
    if (!m || m.notation.trim() !== s.notation.trim()) return null;
    if (m.direction && s.direction && m.direction !== s.direction && !s.directionUncertain && !m.directionUncertain) return null;
  }
  return {
    ...mine,
    reportedSum: mine.reportedSum ?? img.reportedSum,
    reportedInnerTens: mine.reportedInnerTens ?? img.reportedInnerTens,
    shots: mine.shots.map((m) => {
      const s = twin(m);
      return s && m.direction === null && s.direction !== null
        ? { ...m, direction: s.direction, directionUncertain: s.directionUncertain, directionSourceImageId: s.sourceImageId ?? null }
        : m;
    }),
  };
}

/** Accumulated totals per program position documented by placed monitor readings or the confirmed result. */
function documentedLadder(placed: { o: ImageObservation; n: NormalizedReading }[], confirmed: ScorecardResult | null): Map<number, LadderStep> {
  const ladder = new Map<number, LadderStep>();
  for (const { o, n } of placed) {
    const accumulated = o.result.panel?.accumulatedTotal ?? null;
    const shown = n.result.series.find((s) => s.kind === 'counting' && s.seriesNumber === n.position);
    const sum = shown ? seriesSumOf(shown) : null;
    if (n.normalized && n.position !== null && accumulated !== null && sum !== null && !ladder.has(n.position)) ladder.set(n.position, { accumulated, sum });
  }
  const own = (confirmed?.series ?? []).filter((s) => s.kind === 'counting').sort((a, b) => (a.seriesNumber ?? 0) - (b.seriesNumber ?? 0));
  let acc = 0;
  for (let i = 0; i < own.length; i += 1) {
    const sum = seriesSumOf(own[i]);
    if (own[i].seriesNumber !== i + 1 || sum === null) break;
    acc += sum;
    if (!ladder.has(i + 1)) ladder.set(i + 1, { accumulated: acc, sum });
  }
  return ladder;
}

function describe(s: ScorecardSeries): string {
  if (s.shots.length > 0) return `${s.shots.length} skudd: ${shotSum(s)}`;
  return `sum ${s.reportedSum ?? '?'}/${s.reportedInnerTens ?? '?'}`;
}

function firstText(obs: ImageObservation[], pick: (r: ScorecardResult) => string, label: string, warnings: string[]): string {
  const values = [...new Set(obs.map((o) => pick(o.result).trim()).filter(Boolean))];
  if (values.length > 1) warnings.push(`Bildene viser ulik ${label}: ${values.join(' / ')}. Kontroller at de gjelder samme resultat.`);
  return values[0] ?? '';
}

/** Each detail field from the first image that documents it; an empty field never hides another image's value. */
const DETAIL_DATE_LABELS: Record<string, string> = { printedAt: 'utskriftsdato', eventDate: 'stevnedato', eventNameDate: 'dato i arrangementsnavnet' };
const dayPart = (v: unknown) => String(v).trim().split(/[ T]/)[0];

/** Empty fields are filled from later images; a known value is never overwritten. Dates on different days are left unknown, never picked automatically. */
function mergeDetails(obs: ImageObservation[], warnings: string[]): ScorecardResult['details'] {
  const all = obs.map((o) => o.result.details).filter((d): d is NonNullable<ScorecardResult['details']> => !!d);
  if (all.length === 0) return null;
  const out = { ...all[0] } as Record<string, unknown>;
  const conflicted = new Map<string, unknown[]>();
  const empty = (v: unknown) => v === null || v === undefined || v === '';
  for (const d of all.slice(1)) {
    for (const [k, v] of Object.entries(d)) {
      if (empty(v)) continue;
      const seen = conflicted.get(k);
      if (seen) {
        if (!seen.some((x) => dayPart(x) === dayPart(v))) seen.push(v);
      } else if (empty(out[k])) out[k] = v;
      else if (DETAIL_DATE_LABELS[k] && dayPart(v) !== dayPart(out[k])) {
        conflicted.set(k, [out[k], v]);
        out[k] = null;
      }
    }
  }
  for (const [k, values] of conflicted) {
    warnings.push(`Bildene viser ulik ${DETAIL_DATE_LABELS[k]} (${values.join(' og ')}). Datoen er ikke valgt automatisk – kontroller datoen ved lagring.`);
  }
  return out as unknown as ScorecardResult['details'];
}

function latest<T>(obs: ImageObservation[], pick: (r: ScorecardResult) => T | null | undefined): T | null {
  for (let i = obs.length - 1; i >= 0; i -= 1) {
    const v = pick(obs[i].result);
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

/** Distinct shooter names; spelling variants of the same name are one name with a note. */
function shooterName(obs: ImageObservation[], warnings: string[], notes: string[]): string {
  const names = [...new Set(obs.map((o) => o.result.metadata.shooterName.trim()).filter(Boolean))];
  const groups: string[][] = [];
  for (const n of names) {
    const g = groups.find((x) => compareShooterNames(x[0], n) !== 'different');
    if (g) g.push(n);
    else groups.push([n]);
  }
  if (groups.length > 1) {
    warnings.push(`Bildene viser ulik skytter: ${names.join(' / ')}. Kontroller at de gjelder samme resultat.`);
  } else if (groups[0]?.some((n) => compareShooterNames(groups[0][0], n) === 'transliterated')) {
    notes.push(`Skytternavnet er skrevet ulikt i bildene (${groups[0].join(' / ')}). Det tolkes som mulig samme navn; kontroller at bildene gjelder samme skytter.`);
  }
  return names[0] ?? '';
}

function overallCompleteness(obs: ImageObservation[], series: ScorecardSeries[], monitorSet: boolean): ResultCompleteness {
  const counting = series.filter((s) => s.kind === 'counting');
  // A placed monitor image shows one moment of the shooting; whether the result is complete follows
  // from the placed series and the confirmed program, not from the image's own status.
  if (monitorSet) {
    const numbered = counting.every((s, i) => s.seriesNumber === i + 1 && s.shots.length > 0);
    return counting.length > 0 && numbered ? 'complete' : 'partial';
  }
  if (obs[obs.length - 1]?.result.completeness === 'in_progress') return 'in_progress';
  if (counting.length > 0 && counting.every((s) => s.shots.length === 0)) return 'aggregates_only';
  const complete = obs.every((o) => (o.result.completeness ?? 'complete') === 'complete')
    && counting.every((s) => s.shots.length > 0 && (s.expectedShotCount === null || s.shots.length >= s.expectedShotCount));
  return complete ? 'complete' : 'partial';
}

export function consolidate(observations: ImageObservation[], resolutions: Resolutions = {}, confirmed: ScorecardResult | null = null): Consolidation {
  const cb: ConflictBuilder = { conflicts: [], resolutions };
  const warnings: string[] = [];
  const notes: string[] = [];

  // Series-level placement is settled before any shot is compared. A monitor image that shows more of
  // the program sorts later, so the result does not depend on upload order.
  const chain = placeKongsbergChain(observations.map((o) => o.result));
  const placed = observations.map((o, i) => {
    const first = normalizeReading(o.result, null, chain[i]);
    if (first.candidates.length <= 1) return { o, n: first };
    const choice = decide(cb, {
      id: `placement:${o.imageId}`,
      title: `Bilde ${o.imageOrder}: hvilken serie i programmet viser «${o.result.series.find((s) => s.shots.length > 0)?.label.trim() || 'monitoren'}»?`,
      options: first.candidates.map((p) => ({ label: `Serie ${p}`, imageOrders: [o.imageOrder] })),
      defaultChoice: null,
    });
    return { o, n: choice === null ? first : normalizeReading(o.result, first.candidates[choice], chain[i]) };
  });
  // Each image keeps its own source type: a scorecard is placed against what the other images document.
  const ladder = documentedLadder(placed, confirmed);
  placed.forEach((p) => {
    if (p.n.normalized) return;
    const card = placeScorecard(p.o.result, ladder);
    if (card.normalized) p.n = card;
    else if (p.o.result.sourceDetection?.type === 'scorecard' && ladder.size > 0 && observations.length > 1) {
      warnings.push(`Bilde ${p.o.imageOrder}: gravlappen kunne ikke knyttes sikkert til seriene i de andre bildene. Kontroller at ingen serie er registrert to ganger.`);
    }
  });
  placed.sort((a, b) => (a.n.position ?? 0) - (b.n.position ?? 0) || a.o.imageOrder - b.o.imageOrder);
  placed.forEach(({ o, n }) => n.note && notes.push(`Bilde ${o.imageOrder}: ${n.note}`));
  const obs: ImageObservation[] = placed.map(({ o, n }) => ({ ...o, result: n.result }));

  const groups = new Map<string, Candidate[]>();
  const unkeyed: Candidate[] = [];
  for (const o of obs) {
    for (const s of o.result.series) {
      const cand = { series: tagSeries(s, o.imageId), imageId: o.imageId, imageOrder: o.imageOrder };
      const key = seriesKeyOf(s);
      if (key === null) unkeyed.push(cand);
      else groups.set(key, [...(groups.get(key) ?? []), cand]);
    }
  }

  const confirmedByKey = new Map<string, ScorecardSeries>();
  const confirmedUnkeyed: ScorecardSeries[] = [];
  for (const s of confirmed?.series ?? []) {
    const key = seriesKeyOf(s);
    if (key === null) confirmedUnkeyed.push(s);
    else confirmedByKey.set(key, s);
  }

  const merged: { key: string | null; series: ScorecardSeries }[] = [];
  const keys = new Set([...groups.keys(), ...confirmedByKey.keys()]);
  for (const key of keys) {
    const cands = groups.get(key) ?? [];
    const mine = confirmedByKey.get(key);
    const name = (mine ?? cands[0]?.series)?.label || 'Serie';
    const fromImages = cands.length > 0 ? mergeGroup(key, cands, cb, name) : null;
    if (cands.length > 1) notes.push(`${name} finnes i ${imageLabel(cands.map((c) => c.imageOrder))} og lagres én gang.`);
    let chosen = mine ?? fromImages!;
    const supplemented = mine && fromImages ? supplementConfirmed(mine, fromImages) : null;
    if (supplemented) chosen = supplemented;
    else if (mine && fromImages && !sameSeriesValues(mine, fromImages)) {
      const choice = decide(cb, {
        id: `confirmed:${key}`,
        title: `${name}: et nytt bilde viser andre verdier enn du har bekreftet`,
        options: [
          { label: `Behold bekreftet (${describe(mine)})`, imageOrders: [] },
          { label: `Bruk bildet (${describe(fromImages)})`, imageOrders: cands.map((c) => c.imageOrder) },
        ],
        defaultChoice: 0,
      });
      chosen = choice === 1 ? fromImages : mine;
    }
    merged.push({ key, series: { ...chosen, id: mine?.id ?? `c-${key}` } });
  }

  const confirmedImages = new Set((confirmed?.series ?? []).map((s) => s.sourceImageId).filter(Boolean));
  confirmedUnkeyed.forEach((s) => merged.push({ key: null, series: s }));
  unkeyed
    .filter((c) => !confirmedImages.has(c.imageId))
    .forEach((c, i) => {
      merged.push({ key: null, series: { ...c.series, id: `c-u${c.imageOrder}-${i}` } });
      warnings.push(`En serie i bilde ${c.imageOrder} mangler nummer og navn. Kontroller at den ikke allerede er registrert fra et annet bilde.`);
    });

  // A single image (e.g. a partial gravlapp) is printed in shooting order; numbers derived from shot numbers are not program positions.
  if (obs.length > 1 || confirmed) {
    merged.sort((a, b) => {
      const [ka, na, ra] = seriesSort(a.key);
      const [kb, nb, rb] = seriesSort(b.key);
      return ka - kb || na - nb || ra.localeCompare(rb);
    });
  }
  const series = merged.map(({ series: s }) => ({ ...s, shots: s.shots.map((x, i) => ({ ...x, id: `${s.id}-${i + 1}` })) }));

  const first = obs[0]?.result;
  const detections = obs.map((o) => o.result.sourceDetection).filter((d): d is ResultSourceDetection => !!d);
  const ids = new Set(detections.map((d) => d.id));
  const types = new Set(detections.map((d) => d.type));
  const mixedSource = ids.size > 1;
  const parts: { id: ResultSourceId; imageIds: string[] }[] = [];
  obs.forEach((o) => {
    const id = o.result.sourceDetection?.id ?? 'unknown';
    const part = parts.find((p) => p.id === id);
    if (part) part.imageIds.push(o.imageId);
    else parts.push({ id, imageIds: [o.imageId] });
  });
  const sourceDetection: ResultSourceDetection | null =
    detections.length === 0
      ? null
      : mixedSource
        ? { type: types.size === 1 ? detections[0].type : 'unknown', id: 'mixed', uncertain: ids.has('unknown') || detections.some((d) => d.uncertain), parts }
        : { ...detections[0], uncertain: detections.some((d) => d.uncertain) };

  const reportedTotal = latest(obs, (r) => r.reportedTotal);
  if (obs.length > 1 && obs.filter((o) => o.result.reportedTotal !== null).length > 1) {
    notes.push('Totalsummer fra flere bilder er ikke lagt sammen. Summen fra det siste bildet som viser en total brukes til kontroll.');
  }
  const vendors = [...new Set(obs.map((o) => o.result.vendor).filter((v) => v !== 'unknown'))];
  const models = [...new Set(obs.map((o) => o.result.source.model).filter(Boolean))];

  const result: ScorecardResult = {
    vendor: vendors.length === 1 ? vendors[0] : 'unknown',
    metadata: {
      shooterName: shooterName(obs, warnings, notes),
      date: firstText(obs, (r) => r.metadata.date, 'dato', warnings),
      eventType: obs.map((o) => o.result.metadata.eventType).find((t) => t && t !== 'unknown') ?? 'unknown',
      eventName: firstText(obs, (r) => r.metadata.eventName, 'stevne', warnings),
      organizer: firstText(obs, (r) => r.metadata.organizer, 'arrangør', []),
      shooterClass: firstText(obs, (r) => r.metadata.shooterClass, 'klasse', warnings),
      program: firstText(obs, (r) => r.metadata.program, 'program', []),
      distanceMeters: obs.map((o) => o.result.metadata.distanceMeters).find((d) => d !== null) ?? null,
      position: obs.map((o) => o.result.metadata.position).find((p) => p && p !== 'unknown') ?? 'unknown',
    },
    details: mergeDetails(obs, warnings),
    series,
    reportedTotal,
    reportedInnerTens: reportedTotal === null ? null : latest(obs, (r) => (r.reportedTotal !== null ? r.reportedInnerTens : null)),
    source: {
      kind: 'ai',
      label: obs.length === 1 ? (first?.source.label ?? 'AI-lesing') : `Sammenstilt fra ${obs.length} bilder`,
      note: first?.source.note ?? '',
      model: models.length > 0 ? models.join(', ') : null,
    },
    sourceDetection,
    panel: latest(obs, (r) => r.panel),
    completeness: overallCompleteness(obs, series, placed.length > 0 && placed.every(({ n }) => n.normalized && n.position !== null)),
  };

  const lanes = [...new Set(obs.map((o) => o.result.panel?.lane?.trim()).filter(Boolean))];
  if (lanes.length > 1) warnings.push(`Bildene viser ulike skiver eller baner: ${lanes.join(' / ')}.`);

  const unresolved = cb.conflicts.filter((c) => {
    const r = resolutions[c.id];
    return c.defaultChoice === null && !(typeof r === 'number' && r >= 0 && r < c.options.length);
  }).length;

  return { result, conflicts: cb.conflicts, unresolved, warnings, notes, mixedSource };
}
