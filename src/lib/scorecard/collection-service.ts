import { supabase } from '../supabase';
import type { ScorecardSourceImageRow, ScorecardSourceObservationRow, SourceImageStatus } from '../../types/database';
import { checkImageFile, checkImageSignature } from './image-file';
import { importErrorMessage, type ImportBackend, type ImportOutcome } from './import-service';
import type { FinalizePayload } from './import-payload';
import type { LabImage } from './lab-session';
import { parseAiUsage, type ScorecardAiUsage } from './ai-contract';
import type { ScorecardResult } from './types';

/*
 * Multi-image result import ("collection"): open -> add image + private upload (per image) ->
 * observation per analysed image -> one transactional finalize. Images are uploaded when added so a
 * reload or app switch can resume from the server; analysis only happens when the user asks for it.
 */

export type CollectionMode = 'new_session' | 'supplement_active' | 'supplement_saved';

export interface CollectionImage {
  id: string;
  order: number;
  storagePath: string;
  sha256: string;
  status: SourceImageStatus;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
}

export type Step<T> = { ok: true; value: T } | { ok: false; message: string };

const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
const fail = <T>(message: string): Step<T> => ({ ok: false, message });

const alreadyExists = (e: { message: string; statusCode?: string | number }) =>
  String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message);

export async function openCollection(
  backend: ImportBackend,
  idempotencyKey: string,
  mode: CollectionMode,
  targetSessionId: string | null,
): Promise<Step<{ importId: string }>> {
  const r = await backend.rpc('result_import_open', { p_idempotency_key: idempotencyKey, p_mode: mode, p_target_session_id: targetSessionId });
  if (r.error) return fail(importErrorMessage(r.error.message));
  const d = (r.data ?? {}) as { import_id?: unknown; status?: unknown; training_session_id?: unknown };
  if (d.status === 'completed') return fail('Disse bildene er allerede lagret.');
  if (d.status !== 'pending' || !isUuid(d.import_id)) return fail('Uventet svar fra serveren.');
  return { ok: true, value: { importId: d.import_id } };
}

/** Registers the image and uploads the private original. Adding the same image twice returns the first. */
export async function addCollectionImage(backend: ImportBackend, importId: string, image: LabImage): Promise<Step<CollectionImage & { existing: boolean }>> {
  const basic = checkImageFile({ type: image.info.type, size: image.info.sizeBytes });
  if (!basic.ok) return fail(basic.message);
  const signature = await checkImageSignature(image.file, image.info.type);
  if (!signature.ok) return fail(signature.message);

  const r = await backend.rpc('result_import_add_image', {
    p_import_id: importId,
    p_file_sha256: image.info.sha256,
    p_original_filename: (image.info.name || 'resultatbilde').slice(0, 255),
    p_mime_type: image.info.type,
    p_file_size_bytes: image.info.sizeBytes,
  });
  if (r.error) return fail(importErrorMessage(r.error.message));
  const d = (r.data ?? {}) as { image_id?: unknown; storage_path?: unknown; image_order?: unknown; status?: unknown; existing?: unknown };
  if (!isUuid(d.image_id) || typeof d.storage_path !== 'string' || typeof d.image_order !== 'number') return fail('Uventet svar fra serveren.');

  const upload = await backend.upload(d.storage_path, image.file, image.info.type);
  if (upload.error && !alreadyExists(upload.error)) {
    if (d.existing !== true) await backend.rpc('result_import_remove_image', { p_image_id: d.image_id });
    return fail('Bildet kunne ikke lagres. Prøv igjen.');
  }
  return {
    ok: true,
    value: {
      id: d.image_id,
      order: d.image_order,
      storagePath: d.storage_path,
      sha256: image.info.sha256,
      status: (typeof d.status === 'string' ? d.status : 'not_analyzed') as SourceImageStatus,
      fileName: image.info.name || 'resultatbilde',
      sizeBytes: image.info.sizeBytes,
      mimeType: image.info.type,
      existing: d.existing === true,
    },
  };
}

export async function removeCollectionImage(backend: ImportBackend, imageId: string): Promise<Step<null>> {
  const r = await backend.rpc('result_import_remove_image', { p_image_id: imageId });
  return r.error ? fail(importErrorMessage(r.error.message)) : { ok: true, value: null };
}

export async function setCollectionImageStatus(backend: ImportBackend, imageId: string, status: 'analyzing' | 'failed' | 'needs_review'): Promise<void> {
  await backend.rpc('result_import_set_image_status', { p_image_id: imageId, p_status: status });
}

export interface ObservationInput {
  origin: 'ai' | 'reused' | 'manual';
  model: string | null;
  promptVersion: string | null;
  /** Only the chosen panel is stored; other shooters on a live view are never kept. */
  reading: ScorecardResult;
  panelIndex: number | null;
  usage: ScorecardAiUsage | null;
  needsReview: boolean;
}

export const OBSERVATION_SCHEMA_VERSION = 3;

export async function recordCollectionObservation(backend: ImportBackend, imageId: string, o: ObservationInput): Promise<Step<{ observationId: string }>> {
  const r = await backend.rpc('result_import_record_observation', {
    p_image_id: imageId,
    p_origin: o.origin,
    p_ai_model: o.model,
    p_prompt_version: o.promptVersion,
    p_reading_schema_version: String(OBSERVATION_SCHEMA_VERSION),
    p_reading: o.reading,
    p_panel: o.panelIndex === null ? null : { index: o.panelIndex },
    p_usage: o.usage,
    p_needs_review: o.needsReview,
  });
  if (r.error) return fail(importErrorMessage(r.error.message));
  const d = (r.data ?? {}) as { observation_id?: unknown };
  return isUuid(d.observation_id) ? { ok: true, value: { observationId: d.observation_id } } : fail('Uventet svar fra serveren.');
}

/** One transaction on the server. A refused payload leaves the collection open so it can be corrected. */
export async function finalizeCollection(backend: ImportBackend, importId: string, payload: FinalizePayload): Promise<ImportOutcome> {
  const fin = await backend.rpc('scorecard_import_finalize', { p_import_id: importId, p_payload: payload });
  if (fin.error) return { ok: false, duplicateSessionId: null, message: importErrorMessage(fin.error.message) };
  const f = (fin.data ?? {}) as { status?: unknown; training_session_id?: unknown };
  if (f.status !== 'completed' || !isUuid(f.training_session_id)) return { ok: false, duplicateSessionId: null, message: 'Uventet svar fra serveren.' };
  return { ok: true, sessionId: f.training_session_id, alreadyImported: false };
}

/** Discards the collection; its originals are queued for cleanup by the server. */
export async function cancelCollection(backend: ImportBackend, importId: string): Promise<void> {
  await backend.rpc('scorecard_import_mark_failed', { p_import_id: importId, p_reason: 'cancelled' });
}

export interface StoredObservation {
  id: string;
  imageId: string;
  origin: 'ai' | 'reused' | 'manual';
  model: string | null;
  promptVersion: string | null;
  reading: ScorecardResult;
  panelIndex: number | null;
  usage: ScorecardAiUsage | null;
  createdAt: string;
}

function toStored(row: ScorecardSourceObservationRow): StoredObservation | null {
  const reading = row.reading as ScorecardResult | null;
  if (!reading || typeof reading !== 'object' || !Array.isArray(reading.series) || !reading.metadata) return null;
  const panel = row.panel as { index?: unknown } | null;
  return {
    id: row.id,
    imageId: row.image_id,
    origin: row.origin,
    model: row.ai_model,
    promptVersion: row.prompt_version,
    reading,
    panelIndex: typeof panel?.index === 'number' ? panel.index : null,
    usage: parseAiUsage(row.usage),
    createdAt: row.created_at,
  };
}

/** Images and observations of the caller's own collection (row level security applies). By default only the latest per image. */
export async function loadCollection(importId: string, allObservations = false): Promise<Step<{ images: CollectionImage[]; observations: StoredObservation[] }>> {
  const [imgs, obs] = await Promise.all([
    supabase.from('scorecard_source_images').select('*').eq('import_id', importId).order('image_order'),
    supabase.from('scorecard_source_observations').select('*').eq('import_id', importId).order('created_at', { ascending: false }),
  ]);
  if (imgs.error || obs.error) return fail('Bildene kunne ikke hentes.');
  const images = ((imgs.data ?? []) as ScorecardSourceImageRow[]).map((r) => ({
    id: r.id,
    order: r.image_order,
    storagePath: r.storage_path,
    sha256: r.file_sha256,
    status: r.status,
    fileName: r.original_filename,
    sizeBytes: r.file_size_bytes,
    mimeType: r.mime_type,
  }));
  const seen = new Set<string>();
  const observations: StoredObservation[] = [];
  for (const row of (obs.data ?? []) as ScorecardSourceObservationRow[]) {
    if (!allObservations && seen.has(row.image_id)) continue;
    const s = toStored(row);
    if (s) {
      seen.add(row.image_id);
      observations.push(s);
    }
  }
  return { ok: true, value: { images, observations } };
}

/** Earlier analysis of the same file by the same user with the same reading version; reusing it costs nothing. */
export async function findReusableObservation(sha256: string): Promise<StoredObservation | null> {
  const { data, error } = await supabase
    .from('scorecard_source_observations')
    .select('*')
    .eq('file_sha256', sha256)
    .eq('reading_schema_version', OBSERVATION_SCHEMA_VERSION)
    .in('origin', ['ai', 'reused'])
    .order('created_at', { ascending: false })
    .limit(1);
  if (error || !data || data.length === 0) return null;
  return toStored(data[0] as ScorecardSourceObservationRow);
}

/** Downloads a stored original so it can be analysed after a reload. */
export async function downloadOriginal(storagePath: string): Promise<Blob | null> {
  const { data, error } = await supabase.storage.from('scorecard-originals').download(storagePath);
  return error || !data ? null : data;
}

export interface PendingCollection {
  key: string;
  importId: string;
  images: number;
  analyzed: number;
}

/** The caller's newest unfinished collection for a session, so it can be resumed on any device. */
export async function findPendingCollection(mode: CollectionMode, sessionId: string): Promise<PendingCollection | null> {
  const { data, error } = await supabase
    .from('scorecard_imports')
    .select('id, idempotency_key')
    .eq('import_kind', 'collection')
    .eq('status', 'pending')
    .eq('import_mode', mode)
    .eq('target_session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(1);
  const row = (data ?? [])[0] as { id?: unknown; idempotency_key?: unknown } | undefined;
  if (error || !row || !isUuid(row.id) || !isUuid(row.idempotency_key)) return null;
  const { data: imgs } = await supabase.from('scorecard_source_images').select('status').eq('import_id', row.id);
  const statuses = ((imgs ?? []) as { status: SourceImageStatus }[]).map((i) => i.status);
  return {
    key: row.idempotency_key,
    importId: row.id,
    images: statuses.length,
    analyzed: statuses.filter((s) => s === 'analyzed' || s === 'needs_review').length,
  };
}

export interface CollectionListItem {
  id: string;
  status: string;
  mode: CollectionMode | null;
  createdAt: string;
}

/** The caller's newest collections, for the admin lab. */
export async function listRecentCollections(limit = 10): Promise<CollectionListItem[]> {
  const { data, error } = await supabase
    .from('scorecard_imports')
    .select('id, status, import_mode, created_at')
    .eq('import_kind', 'collection')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as { id: string; status: string; import_mode: CollectionMode | null; created_at: string }[]).map((r) => ({
    id: r.id,
    status: r.status,
    mode: r.import_mode,
    createdAt: r.created_at,
  }));
}

export interface CollectionDuplicates {
  /** Images already used in an own completed import, with the session they were saved to. */
  exact: { imageId: string; sessionId: string | null }[];
  /** Own saved sessions with the same date, shooter and result. Never blocks saving. */
  possibleSessionIds: string[];
}

export function parseCollectionDuplicates(raw: unknown): CollectionDuplicates | null {
  const d = (raw ?? null) as { exact?: unknown; possible_session_ids?: unknown } | null;
  if (!d || !Array.isArray(d.exact) || !Array.isArray(d.possible_session_ids)) return null;
  const exact = d.exact
    .map((e) => e as { image_id?: unknown; session_id?: unknown })
    .filter((e) => isUuid(e.image_id))
    .map((e) => ({ imageId: e.image_id as string, sessionId: isUuid(e.session_id) ? e.session_id : null }));
  return { exact, possibleSessionIds: d.possible_session_ids.filter(isUuid) };
}

export async function findCollectionDuplicates(backend: ImportBackend, importId: string, fingerprint: string | null): Promise<CollectionDuplicates | null> {
  const r = await backend.rpc('result_import_find_duplicates', { p_import_id: importId, p_result_fingerprint: fingerprint });
  return r.error ? null : parseCollectionDuplicates(r.data);
}

/** Turns an unsaved new-session collection into a supplement of an own session; images and readings are kept. */
export async function retargetCollection(backend: ImportBackend, importId: string, sessionId: string): Promise<Step<{ mode: CollectionMode }>> {
  const r = await backend.rpc('result_import_retarget', { p_import_id: importId, p_target_session_id: sessionId });
  if (r.error) return fail(importErrorMessage(r.error.message));
  const mode = (r.data as { import_mode?: unknown } | null)?.import_mode;
  return mode === 'supplement_active' || mode === 'supplement_saved' ? { ok: true, value: { mode } } : fail('Uventet svar fra serveren.');
}

export interface StashedPanels {
  panels: ScorecardResult[];
  usage: ScorecardAiUsage | null;
  model: string | null;
  promptVersion: string | null;
  readerWarnings: string[];
}

/** Keeps the panels of a multi-person image until one is chosen, so a reload needs no new reading. */
export async function stashPanels(backend: ImportBackend, imageId: string, p: StashedPanels): Promise<boolean> {
  const r = await backend.rpc('result_import_stash_panels', {
    p_image_id: imageId,
    p_ai_model: p.model,
    p_prompt_version: p.promptVersion,
    p_reading_schema_version: String(OBSERVATION_SCHEMA_VERSION),
    p_panels: p.panels,
    p_usage: p.usage,
    p_reader_warnings: p.readerWarnings,
  });
  return !r.error;
}

export async function discardPanels(backend: ImportBackend, imageId: string): Promise<void> {
  await backend.rpc('result_import_discard_panels', { p_image_id: imageId });
}

const isReading = (v: unknown): v is ScorecardResult => {
  const r = v as ScorecardResult | null;
  return !!r && typeof r === 'object' && Array.isArray(r.series) && !!r.metadata;
};

export interface PanelCandidateRow {
  image_id: string;
  import_id: string;
  file_sha256: string;
  ai_model: string | null;
  prompt_version: string | null;
  reading_schema_version: number | null;
  panels: unknown;
  usage: unknown;
  reader_warnings: unknown;
  expires_at: string;
}

/**
 * A stored panel set is only offered again when it belongs to this import and image, was read from the
 * same file with the current reading version, has not expired and still has at least two valid panels.
 */
export function acceptPanelCandidate(row: PanelCandidateRow, importId: string, image: Pick<CollectionImage, 'id' | 'sha256'>, now = Date.now()): StashedPanels | null {
  if (row.import_id !== importId || row.image_id !== image.id || row.file_sha256 !== image.sha256) return null;
  if (row.reading_schema_version !== OBSERVATION_SCHEMA_VERSION) return null;
  if (!(Date.parse(row.expires_at) > now)) return null;
  if (!Array.isArray(row.panels) || row.panels.length < 2 || !row.panels.every(isReading)) return null;
  return {
    panels: row.panels,
    usage: parseAiUsage(row.usage),
    model: row.ai_model,
    promptVersion: row.prompt_version,
    readerWarnings: Array.isArray(row.reader_warnings) ? row.reader_warnings.filter((w): w is string => typeof w === 'string') : [],
  };
}

export async function loadPanelCandidates(importId: string): Promise<PanelCandidateRow[]> {
  const { data, error } = await supabase
    .from('scorecard_panel_candidates')
    .select('image_id, import_id, file_sha256, ai_model, prompt_version, reading_schema_version, panels, usage, reader_warnings, expires_at')
    .eq('import_id', importId);
  return error || !data ? [] : (data as PanelCandidateRow[]);
}

/** Server-set limit for simultaneous readings in «Les alle». */
export async function fetchParallelReadLimit(): Promise<number> {
  const { data } = await supabase.from('scorecard_import_settings').select('max_parallel_reads').maybeSingle();
  const n = (data as { max_parallel_reads?: unknown } | null)?.max_parallel_reads;
  return typeof n === 'number' && n >= 1 ? Math.min(n, 6) : 2;
}

const RESUME_PREFIX = 'feltassistenten.result-import.';

export interface ResumeInfo {
  key: string;
  mode: CollectionMode;
  sessionId: string | null;
}

/** Only the idempotency key is kept locally; everything else is read back from the server. */
export function rememberCollection(info: ResumeInfo): void {
  try {
    localStorage.setItem(`${RESUME_PREFIX}${info.mode}:${info.sessionId ?? 'new'}`, info.key);
  } catch {
    /* private mode: resume falls back to the server's pending import for active sessions */
  }
}

export function recallCollectionKey(mode: CollectionMode, sessionId: string | null): string | null {
  try {
    const v = localStorage.getItem(`${RESUME_PREFIX}${mode}:${sessionId ?? 'new'}`);
    return v && isUuid(v) ? v : null;
  } catch {
    return null;
  }
}

export function forgetCollection(mode: CollectionMode, sessionId: string | null): void {
  try {
    localStorage.removeItem(`${RESUME_PREFIX}${mode}:${sessionId ?? 'new'}`);
  } catch {
    /* nothing stored */
  }
}
