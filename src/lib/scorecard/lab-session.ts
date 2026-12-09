import type { ScorecardAiUsage } from './ai-contract';
import type { ImageFileInfo } from './image-file';
import { initialClassification, type ClassificationInput } from './program';
import type { ScorecardResult, ScorecardSeries } from './types';

export type CropSource = 'ai' | 'manual';

export interface LabImage {
  url: string;
  file: Blob;
  info: ImageFileInfo;
}

/** What the target and crop views need from an image; a stored original has no local file. */
export interface ViewImage {
  url: string;
  info: Pick<ImageFileInfo, 'width' | 'height'>;
}

export type LabResultOrigin = 'synthetic' | 'manual' | 'ai';

/** Crop rectangle as fractions (0..1) of the original image. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Missing means drawn by the user. */
  source?: CropSource;
  uncertain?: boolean;
}

const unit = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

/** A rectangle inside the image, or null; stored values are checked again because they come back from the database. */
export function validRect(r: { x: unknown; y: unknown; w: unknown; h: unknown } | null | undefined): { x: number; y: number; w: number; h: number } | null {
  if (!r || !unit(r.x) || !unit(r.y) || !unit(r.w) || !unit(r.h)) return null;
  if (r.w <= 0 || r.h <= 0 || r.x + r.w > 1.0001 || r.y + r.h > 1.0001) return null;
  return { x: r.x, y: r.y, w: r.w, h: r.h };
}

/** The reader's own suggestion, ignoring any user decision. */
export function aiCropsFromResult(result: ScorecardResult): Record<string, CropRect> {
  const crops: Record<string, CropRect> = {};
  for (const s of result.series) {
    const r = s.targetRegion ? validRect(s.targetRegion) : null;
    if (r) crops[s.id] = { ...r, source: 'ai', uncertain: s.targetRegion!.uncertain };
  }
  return crops;
}

/** Crops to show, keyed by series id: the user's confirmed crop wins over the reader's suggestion. */
export function cropsFromResult(result: ScorecardResult): Record<string, CropRect> {
  const crops = aiCropsFromResult(result);
  for (const s of result.series) {
    const c = s.confirmedCrop;
    if (!c) continue;
    const r = c.status === 'manual' ? validRect(c.rect) : null;
    if (r) crops[s.id] = { ...r, source: 'manual' };
    else if (c.status === 'removed') delete crops[s.id];
  }
  return crops;
}

/** The image a series' crop belongs to; null means the import's only image. */
export function cropImageId(s: Pick<ScorecardSeries, 'sourceImageId' | 'confirmedCrop'>): string | null {
  return s.confirmedCrop?.sourceImageId ?? s.sourceImageId ?? null;
}

/**
 * Writes the user's crop decisions into the result before saving. The reader's `targetRegion` is never changed;
 * a series with only the suggestion gets no confirmed crop, so restoring the suggestion leaves nothing behind.
 */
export function withConfirmedCrops(result: ScorecardResult, crops: Record<string, CropRect>): ScorecardResult {
  return {
    ...result,
    series: result.series.map((s) => {
      const { confirmedCrop: _previous, ...rest } = s;
      const c = crops[s.id];
      const sourceImageId = s.sourceImageId ?? null;
      const rect = c && c.source !== 'ai' ? validRect(c) : null;
      if (rect) return { ...rest, confirmedCrop: { status: 'manual', rect, sourceImageId } };
      if (!c && validRect(s.targetRegion)) return { ...rest, confirmedCrop: { status: 'removed', rect: null, sourceImageId } };
      return rest;
    }),
  };
}

/** Applies crop choices made on top of the shown crops: a rectangle replaces, null removes, a missing key keeps. */
export function applyCropOverrides(base: Record<string, CropRect>, overrides: Record<string, CropRect | null>): Record<string, CropRect> {
  const crops = { ...base };
  for (const [id, rect] of Object.entries(overrides)) {
    if (rect) crops[id] = { x: rect.x, y: rect.y, w: rect.w, h: rect.h, source: 'manual' };
    else delete crops[id];
  }
  return crops;
}

export interface LabResult {
  key: string;
  origin: LabResultOrigin;
  /** Hash of the image this result was read from. Always null for synthetic data. */
  boundImageSha256: string | null;
  /** What was read. Never changed after loading. */
  original: ScorecardResult;
  /** Read values with the user's corrections. */
  current: ScorecardResult;
  usage: ScorecardAiUsage | null;
  promptVersion: string | null;
  readerWarnings: string[];
  /** Program choice and series roles. Kept apart from read values. */
  classification: ClassificationInput;
  /** Target graphic per series id: suggested by the reader or drawn by the user on the original image. */
  crops: Record<string, CropRect>;
}

export interface LabSession {
  image: LabImage | null;
  /** The result being viewed and edited. */
  result: LabResult | null;
  /** Every result read from the current image in this session, for comparison. */
  history: LabResult[];
}

/** The image only, when the viewed result was read from it; crops never show on another image. */
export function boundImageOf(state: LabSession): LabImage | null {
  const { image, result } = state;
  return image && result && result.boundImageSha256 === image.info.sha256 ? image : null;
}

export type LabAction =
  | { type: 'image_uploaded'; image: LabImage }
  | { type: 'image_cleared' }
  | { type: 'synthetic_loaded'; key: string; result: ScorecardResult }
  | { type: 'manual_started'; result: ScorecardResult }
  | {
      type: 'ai_loaded';
      imageSha256: string;
      result: ScorecardResult;
      usage: ScorecardAiUsage;
      promptVersion: string;
      readerWarnings: string[];
    }
  | { type: 'analysis_selected'; key: string }
  | { type: 'edited'; update: (r: ScorecardResult) => ScorecardResult }
  | { type: 'classification_changed'; update: (c: ClassificationInput) => ClassificationInput }
  | { type: 'crop_set'; seriesId: string; rect: CropRect | null }
  | { type: 'crop_restore'; seriesId: string };

export const initialLabSession: LabSession = { image: null, result: null, history: [] };

function fresh(key: string, origin: LabResultOrigin, bound: string | null, result: ScorecardResult): LabResult {
  return {
    key,
    origin,
    boundImageSha256: bound,
    original: result,
    current: result,
    usage: null,
    promptVersion: null,
    readerWarnings: [],
    classification: initialClassification,
    crops: {},
  };
}

function nextKey(history: LabResult[], prefix: string): string {
  return `${prefix}-${history.filter((r) => r.key.startsWith(`${prefix}-`)).length + 1}`;
}

/** Replaces the active result and its copy in the history. */
function updateActive(state: LabSession, update: (r: LabResult) => LabResult): LabSession {
  if (!state.result) return state;
  const next = update(state.result);
  return {
    ...state,
    result: next,
    history: state.history.map((r) => (r.key === next.key ? next : r)),
  };
}

/**
 * Keeps image and result consistent: a new image always starts with no result,
 * synthetic data is never shown next to an uploaded image, and an AI result is
 * only accepted for the image it was requested for. Results read from the same
 * image are kept side by side so several models can be compared.
 */
export function labReducer(state: LabSession, action: LabAction): LabSession {
  switch (action.type) {
    case 'image_uploaded':
      return { image: action.image, result: null, history: [] };

    case 'image_cleared':
      return { image: null, result: state.result?.boundImageSha256 ? null : state.result, history: [] };

    case 'synthetic_loaded':
      return { image: null, result: fresh(action.key, 'synthetic', null, action.result), history: [] };

    case 'manual_started': {
      if (!state.image) return { ...state, result: fresh('manual', 'manual', null, action.result), history: [] };
      const r = fresh(nextKey(state.history, 'manual'), 'manual', state.image.info.sha256, action.result);
      return { ...state, result: r, history: [...state.history, r] };
    }

    case 'ai_loaded': {
      if (!state.image || state.image.info.sha256 !== action.imageSha256) return state;
      const r: LabResult = {
        ...fresh(nextKey(state.history, 'ai'), 'ai', action.imageSha256, action.result),
        usage: action.usage,
        promptVersion: action.promptVersion,
        readerWarnings: action.readerWarnings,
        crops: cropsFromResult(action.result),
      };
      return { ...state, result: r, history: [...state.history, r] };
    }

    case 'analysis_selected': {
      const r = state.history.find((h) => h.key === action.key);
      return r ? { ...state, result: r } : state;
    }

    case 'edited':
      return updateActive(state, (r) => ({ ...r, current: action.update(r.current) }));

    case 'classification_changed':
      return updateActive(state, (r) => ({ ...r, classification: action.update(r.classification) }));

    case 'crop_set':
      return updateActive(state, (r) => {
        const crops = { ...r.crops };
        if (action.rect) crops[action.seriesId] = { x: action.rect.x, y: action.rect.y, w: action.rect.w, h: action.rect.h, source: 'manual' };
        else delete crops[action.seriesId];
        return { ...r, crops };
      });

    case 'crop_restore':
      return updateActive(state, (r) => {
        const crops = { ...r.crops };
        const suggestion = aiCropsFromResult(r.original)[action.seriesId];
        if (suggestion) crops[action.seriesId] = suggestion;
        else delete crops[action.seriesId];
        return { ...r, crops };
      });
  }
}

function isEdited(r: LabResult): boolean {
  return r.original !== r.current;
}

/** Image-bound results all live in the history; an unbound result only exists while there is no image. */
function allResults(state: LabSession): LabResult[] {
  if (state.history.length > 0) return state.history;
  return state.result ? [state.result] : [];
}

export function hasUnsavedEdits(state: LabSession): boolean {
  return allResults(state).some(isEdited);
}

/** True when applying the action would throw away any result the user has edited. */
export function wouldDiscardEdits(state: LabSession, action: LabAction): boolean {
  const edited = allResults(state).filter(isEdited);
  if (edited.length === 0) return false;
  const kept = allResults(labReducer(state, action)).map((r) => r.current);
  return edited.some((r) => !kept.includes(r.current));
}
