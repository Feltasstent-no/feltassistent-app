import type { ScorecardImportRow, TrainingSeries, TrainingSession, TrainingShotRow } from '../../types/database';
import { displayName, formatSeconds, type ClassifiedScorecard } from './program';
import { changedShotIds } from './editing';
import type { ScorecardResult, ScorecardSeries } from './types';
import { cropImageId, type CropRect } from './lab-session';

export type SessionImportSummary = Pick<ScorecardImportRow, 'id' | 'storage_path' | 'original_filename' | 'confirmed_at' | 'import_kind' | 'import_mode' | 'source_type' | 'source_id' | 'source_system'>;

export interface StoredSourceImage {
  id: string;
  import_id: string;
  image_order: number;
  storage_path: string;
  original_filename: string;
}

export interface HistoryImage {
  /** Source image id, or the import id for a single-image import. */
  id: string;
  order: number;
  storagePath: string;
  filename: string;
  seriesNames: string[];
}

export interface HistorySourceGroup {
  importId: string;
  label: string;
  sourceLabel: string | null;
  images: HistoryImage[];
}

export const SOURCE_TYPE_LABELS: Record<string, string> = {
  scorecard: 'Gravlapp',
  monitor: 'Elektronisk monitor',
  live: 'Livevisning',
  unknown: 'Ukjent kilde',
};

export const EXACT_SOURCE_LABELS: Record<string, string> = {
  megalink_scorecard: 'Megalink-gravlapp',
  kongsberg_scorecard: 'Kongsberg-gravlapp',
  megalink_monitor: 'Megalink-monitor',
  kongsberg_monitor: 'Kongsberg-monitor',
  megalink_live: 'Megalink Live',
  kongsberg_w5_live: 'Kongsberg W5 Live',
};

interface StoredSourceInfo {
  source_id?: string | null;
  source_type?: string | null;
  source_system?: string | null;
  confirmed_result?: unknown;
}

const PART_NOUNS: Record<string, [string, string]> = {
  scorecard: ['gravlapp', 'gravlapper'],
  monitor: ['monitorbilde', 'monitorbilder'],
  live: ['livebilde', 'livebilder'],
  unknown: ['bilde med ukjent kilde', 'bilder med ukjent kilde'],
};

const VENDOR_NAMES: Record<string, string> = { megalink: 'Megalink', kongsberg: 'Kongsberg' };

const partVendor = (id: string) => (id.startsWith('megalink') ? 'megalink' : id.startsWith('kongsberg') ? 'kongsberg' : null);
const partType = (id: string) => (id.endsWith('_scorecard') ? 'scorecard' : id.endsWith('_monitor') ? 'monitor' : id.endsWith('_live') ? 'live' : 'unknown');

/**
 * «Kongsberg · Blandede kilder» with «4 monitorbilder · 1 gravlapp» when every image's source is known
 * and from one vendor; «Blandede resultatkilder» across vendors. The breakdown is only what was stored.
 */
export function mixedSourceLabel(parts: { id: string; imageIds: string[] }[] | null | undefined, vendor?: string | null): { title: string; detail: string | null } {
  const list = parts ?? [];
  const vendors = new Set(list.map((p) => partVendor(p.id)));
  const single = list.length > 0 && vendors.size === 1 && !vendors.has(null) ? [...vendors][0]! : list.length === 0 && vendor && VENDOR_NAMES[vendor] ? vendor : null;
  const title = single ? `${VENDOR_NAMES[single]} · Blandede kilder` : 'Blandede resultatkilder';
  const counts = new Map<string, number>();
  list.forEach((p) => counts.set(partType(p.id), (counts.get(partType(p.id)) ?? 0) + p.imageIds.length));
  const detail = [...counts].map(([type, n]) => `${n} ${PART_NOUNS[type][n === 1 ? 0 : 1]}`).join(' · ');
  return { title, detail: detail || null };
}

export function sourcePartLabel(id: string): string {
  return EXACT_SOURCE_LABELS[id] ?? SOURCE_TYPE_LABELS.unknown;
}

/**
 * Exact source type from what the import stored: the saved source id, then the detection in the confirmed
 * result, then stored vendor + type. Null when nothing exact was stored (older imports) – never guessed.
 */
export function exactSourceLabel(info: StoredSourceInfo): string | null {
  if (info.source_id && EXACT_SOURCE_LABELS[info.source_id]) return EXACT_SOURCE_LABELS[info.source_id];
  const detection = (info.confirmed_result as { sourceDetection?: { id?: string; parts?: { id: string; imageIds: string[] }[] } } | null | undefined)?.sourceDetection;
  const detected = detection?.id;
  if (info.source_id === 'mixed' || detected === 'mixed') {
    const label = mixedSourceLabel(detected === 'mixed' ? detection?.parts : null, info.source_system);
    return label.detail ? `${label.title} (${label.detail})` : label.title;
  }
  if (typeof detected === 'string' && EXACT_SOURCE_LABELS[detected]) return EXACT_SOURCE_LABELS[detected];
  const vendor = info.source_system;
  const type = info.source_type;
  if ((vendor === 'megalink' || vendor === 'kongsberg') && (type === 'scorecard' || type === 'monitor')) return EXACT_SOURCE_LABELS[`${vendor}_${type}`];
  return null;
}

/**
 * Readable program name for a stored series («1. serie», «Grunnlag», «Omgang»). Uses the confirmed
 * classification when given, otherwise the stored program reference.
 */
export function programSeriesName(s: Pick<TrainingSeries, 'original_label' | 'program_series_ref' | 'order_index' | 'series_role'>, names?: Map<string, string>): string {
  const ref = s.program_series_ref;
  if (ref && names?.has(ref)) return names.get(ref)!;
  if (s.series_role === 'omgang') return 'Omgang';
  const numbered = ref ? /^Serie (\d+)$/.exec(ref) : null;
  if (numbered) return `${numbered[1]}. serie`;
  return seriesName(s);
}

/** Program reference → readable name, from the confirmed classification of the main import. */
export function programNameMap(classified: ClassifiedScorecard | null | undefined): Map<string, string> {
  const map = new Map<string, string>();
  classified?.series.forEach((c) => {
    if (c.role === 'program' || c.role === 'omgang') map.set(c.normalizedName, displayName(c, classified));
  });
  return map;
}

export interface FixedTimeRow {
  name: string;
  max: string;
  used: string;
}

/**
 * Fixed series times from the program/class rules. Used time is shown only when it was stored for that
 * series; it is never derived from the maximum.
 */
export function fixedTimeRows(
  targets: { result: { series: { id: string; label: string }[] }; classified: ClassifiedScorecard } | null | undefined,
  series: Pick<TrainingSeries, 'original_label' | 'shooting_time_seconds'>[],
): FixedTimeRow[] {
  if (!targets) return [];
  const { classified } = targets;
  const labelOf = new Map(targets.result.series.map((s) => [s.id, s.label]));
  return classified.series
    .filter((c) => c.fixedTimeSeconds !== null)
    .map((c) => {
      const stored = series.find((s) => s.original_label !== null && s.original_label === labelOf.get(c.seriesId) && s.shooting_time_seconds !== null);
      return {
        name: displayName(c, classified),
        max: formatSeconds(c.fixedTimeSeconds!),
        used: stored ? formatSeconds(stored.shooting_time_seconds!) : 'Ukjent',
      };
    });
}

/** Shows «Banestevne»/«Trening» once: not as a badge or meta text when the title already says it. */
export function sessionTypeDisplay(title: string, isRangeMatch: boolean): { badge: boolean; metaWord: string | null } {
  const word = isRangeMatch ? 'Banestevne' : 'Trening';
  const mentioned = title.toLocaleLowerCase('nb-NO').includes(word.toLocaleLowerCase('nb-NO'));
  return { badge: isRangeMatch && !mentioned, metaWord: isRangeMatch || mentioned ? null : word };
}

/** The import that created the session; supplements never count as the main result. */
export function primaryImportId(imports: SessionImportSummary[]): string | null {
  return imports.find((i) => !i.import_mode || i.import_mode === 'new_session')?.id ?? null;
}

export function seriesName(s: Pick<TrainingSeries, 'original_label' | 'program_series_ref' | 'order_index'>): string {
  return s.original_label || s.program_series_ref || `Serie ${s.order_index + 1}`;
}

/** Groups originals per import, oldest first, with the series each image documents. */
export function groupSourceImages(imports: SessionImportSummary[], images: StoredSourceImage[], series: TrainingSeries[]): HistorySourceGroup[] {
  const primary = primaryImportId(imports);
  let supplement = 0;
  return imports
    .map((imp) => {
      const own = images.filter((i) => i.import_id === imp.id).sort((a, b) => a.image_order - b.image_order);
      const list: HistoryImage[] = own.map((i) => ({
        id: i.id,
        order: i.image_order,
        storagePath: i.storage_path,
        filename: i.original_filename,
        seriesNames: series.filter((s) => s.source_image_id === i.id).map(seriesName),
      }));
      if (list.length === 0 && imp.storage_path) {
        list.push({
          id: imp.id,
          order: 1,
          storagePath: imp.storage_path,
          filename: imp.original_filename,
          seriesNames: series.filter((s) => s.scorecard_import_id === imp.id).map(seriesName),
        });
      }
      const label = imp.id === primary ? 'Opprinnelig import' : `Supplement ${++supplement}`;
      return { importId: imp.id, label, sourceLabel: exactSourceLabel(imp) ?? (imp.source_type ? SOURCE_TYPE_LABELS[imp.source_type] ?? null : null), images: list };
    })
    .filter((g) => g.images.length > 0);
}

/** «Ingen», a documented count, or «Ukjent» with the reason; never a guess. */
export function correctionsStatus(record: { original_reading: unknown; confirmed_result: unknown; import_kind?: string | null }): { kind: 'none' | 'documented' | 'unknown'; text: string } {
  if (isResultLike(record.original_reading) && isResultLike(record.confirmed_result)) {
    const n = changedShotIds(record.original_reading, record.confirmed_result).size;
    return n === 0 ? { kind: 'none', text: 'Ingen' } : { kind: 'documented', text: `${n} skudd rettet før lagring` };
  }
  if (record.import_kind === 'collection') return { kind: 'unknown', text: 'Ukjent – registreres ikke for import fra flere bilder' };
  return { kind: 'unknown', text: 'Ukjent – opprinnelig avlesning ble ikke lagret' };
}

const isResultLike = (v: unknown): v is ScorecardResult => typeof v === 'object' && v !== null && Array.isArray((v as ScorecardResult).series);

/** «21–25» for a consecutive run, otherwise a list. Null unless every shot has a number from the source. */
export function originalNumberLabel(shots: Pick<TrainingShotRow, 'original_shot_number'>[]): string | null {
  if (shots.length === 0) return null;
  const nums = shots.map((s) => s.original_shot_number);
  if (nums.some((n) => typeof n !== 'number')) return null;
  const sorted = (nums as number[]).slice().sort((a, b) => a - b);
  const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  if (consecutive && sorted.length > 1) return `${sorted[0]}–${sorted[sorted.length - 1]}`;
  return sorted.join(', ');
}

export interface ConsolidatedMain {
  sum: number;
  /** Null when some counting series lack inner tens; never shown as 0. */
  innerTens: number | null;
  shots: number;
  partial: boolean;
}

/**
 * The session's main result after supplements, taken from the session totals the database computed from the
 * unique counting series (sighters and extra competitions excluded). Null while the session is still active.
 */
export function consolidatedMain(
  session: Pick<TrainingSession, 'status' | 'total_score' | 'total_shots' | 'total_inner_hits' | 'inner_hits_complete' | 'result_completeness'>,
): ConsolidatedMain | null {
  if (session.status !== 'completed') return null;
  return {
    sum: session.total_score ?? 0,
    innerTens: session.inner_hits_complete === false ? null : session.total_inner_hits ?? 0,
    shots: session.total_shots ?? 0,
    partial: session.result_completeness === 'partial',
  };
}

/** Every stored image that documents a series: its own image first, then images that supplied shots or directions. */
export function seriesSourceImageIds(s: Pick<ScorecardSeries, 'sourceImageId' | 'shots'>): string[] {
  const ids = [s.sourceImageId, ...s.shots.flatMap((x) => [x.sourceImageId, x.directionSourceImageId])];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))];
}

export type SeriesImageOption = 'crop' | 'whole' | 'none';

/** Crop when one was located, the whole image when only the image exists, otherwise no image button at all. */
export function seriesImageOption(hasImage: boolean, hasCrop: boolean): SeriesImageOption {
  if (!hasImage) return 'none';
  return hasCrop ? 'crop' : 'whole';
}

/** Signed links last a short time; renew shortly before they run out instead of waiting for a broken image. */
export function signedUrlNeedsRenewal(issuedAtMs: number, nowMs: number, ttlSeconds: number, marginSeconds = 30): boolean {
  return nowMs - issuedAtMs >= (ttlSeconds - marginSeconds) * 1000;
}

/** Keeps a crop only when the image shown for its series is the image the crop was made on; otherwise the whole image is shown. */
export function cropsOnShownImages(
  series: Pick<ScorecardSeries, 'id' | 'sourceImageId' | 'confirmedCrop'>[],
  crops: Record<string, CropRect>,
  shownImageId: (seriesId: string) => string | null,
): Record<string, CropRect> {
  return Object.fromEntries(
    Object.entries(crops).filter(([id]) => {
      const s = series.find((x) => x.id === id);
      const own = s ? cropImageId(s) : null;
      return !own || shownImageId(id) === own;
    }),
  );
}

export type StoredImageState<T> = { state: 'none' } | { state: 'loading' } | { state: 'failed' } | { state: 'ready'; image: T };

/** Each attempt asks for a fresh signed link, so an expired or broken link is renewed instead of reused. */
export async function loadStoredImage<T>(
  path: string,
  sign: (path: string) => Promise<string | null>,
  load: (url: string) => Promise<T | null>,
  attempts = 2,
): Promise<StoredImageState<T>> {
  for (let i = 0; i < attempts; i++) {
    const url = await sign(path);
    const image = url ? await load(url) : null;
    if (image) return { state: 'ready', image };
  }
  return { state: 'failed' };
}

export interface SeriesImages<T> {
  image: T | null;
  /** Id of `image`, so a crop is only drawn on the image it was made on. */
  imageId: string | null;
  extras: { label: string; image: T }[];
  /** False only when the series has no stored source image at all; loading or failed images still count. */
  documented: boolean;
  status: 'ready' | 'loading' | 'failed' | 'none';
}

/** The first available image (normally the series' own), then other images its shots or directions came from, labelled by upload order. */
export function resolveSeriesImages<T>(
  s: Pick<ScorecardSeries, 'sourceImageId' | 'shots'> | undefined,
  states: Record<string, StoredImageState<T>>,
  imageOrder: string[],
): SeriesImages<T> {
  const ids = (s ? seriesSourceImageIds(s) : []).filter((id) => id in states);
  const ready = ids.flatMap((id) => {
    const st = states[id];
    return st.state === 'ready' ? [{ id, image: st.image }] : [];
  });
  const primary = ready[0] ?? null;
  const extras = ready
    .filter((r) => r !== primary)
    .map((r) => {
      const order = imageOrder.indexOf(r.id);
      return { label: order >= 0 ? `Bilde ${order + 1}` : 'Bilde', image: r.image };
    });
  const status = ids.length === 0 ? 'none' : ready.length > 0 ? 'ready' : ids.some((id) => states[id].state === 'loading') ? 'loading' : 'failed';
  return { image: primary?.image ?? null, imageId: primary?.id ?? null, extras, documented: ids.length > 0, status };
}
