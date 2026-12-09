import { supabase } from '../supabase';
import type { ScorecardImportRow, TrainingShotRow } from '../../types/database';
import { checkImageFile, checkImageSignature, sha256Hex } from './image-file';
import {
  READING_SCHEMA_VERSION,
  buildFinalizePayload,
  resultIdentity,
  type BuildResult,
  type FinalizePayload,
  type ImportOptions,
  type PayloadSource,
} from './import-payload';
import type { ClassificationInput, ClassifiedScorecard } from './program';
import type { ScorecardResult } from './types';
import type { LabImage, LabResult } from './lab-session';
import type { SessionImportSummary, StoredSourceImage } from './history-sources';

/*
 * Client side of the import: begin -> private upload -> finalize, with mark_failed as compensation.
 * Storage and database cannot share a transaction, so the pending import row is the link between them:
 * a session only ever exists for a completed import, and finalize itself is a single transaction.
 */

export const SCORECARD_BUCKET = 'scorecard-originals';
export const SIGNED_URL_SECONDS = 300;

export type RpcResult = { data: unknown; error: { message: string } | null };

/** Everything the import touches outside the browser; replaced by a fake in tests. */
export interface ImportBackend {
  rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult>;
  upload(path: string, file: Blob, contentType: string): Promise<{ error: { message: string; statusCode?: string | number } | null }>;
  remove(paths: string[]): Promise<{ error: { message: string } | null }>;
}

export const supabaseImportBackend: ImportBackend = {
  async rpc(fn, args) {
    const { data, error } = await supabase.rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  },
  async upload(path, file, contentType) {
    const { error } = await supabase.storage.from(SCORECARD_BUCKET).upload(path, file, { upsert: false, contentType });
    if (!error) return { error: null };
    const statusCode = (error as { statusCode?: string | number }).statusCode;
    return { error: { message: error.message, statusCode } };
  },
  async remove(paths) {
    const { error } = await supabase.storage.from(SCORECARD_BUCKET).remove(paths);
    return { error: error ? { message: error.message } : null };
  },
};

export interface CleanupReport {
  claimed: number;
  done: number;
  failed: number;
}

/*
 * Removes the signed-in user's own originals that the server has queued for cleanup. The server
 * decides what is safe to remove and only marks a job done once the file is verifiably gone, so
 * this can be called repeatedly and interrupted at any point.
 */
export async function runOriginalCleanup(backend: ImportBackend): Promise<CleanupReport> {
  const report: CleanupReport = { claimed: 0, done: 0, failed: 0 };
  // Own unfinished imports past the retention period are expired first, so their images are queued below.
  await backend.rpc('result_import_expire_own_stale', {});
  const claim = await backend.rpc('scorecard_cleanup_claim', { p_limit: 20 });
  if (claim.error || !Array.isArray(claim.data)) return report;
  const jobs = claim.data.filter(
    (j): j is { id: string; storage_path: string } => typeof j?.id === 'string' && typeof j?.storage_path === 'string',
  );
  report.claimed = jobs.length;
  if (jobs.length === 0) return report;
  const removed = await backend.remove(jobs.map((j) => j.storage_path));
  for (const job of jobs) {
    const r = await backend.rpc('scorecard_cleanup_complete', { p_job_id: job.id, p_error: removed.error ? removed.error.message.slice(0, 200) : null });
    if (r.data === 'done') report.done += 1;
    else report.failed += 1;
  }
  return report;
}

export interface DuplicateCheck {
  exactSessionId: string | null;
  possibleSessionIds: string[];
}

const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

export function parseDuplicateCheck(raw: unknown): DuplicateCheck | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { exact_session_id?: unknown; possible_session_ids?: unknown };
  const possible = Array.isArray(r.possible_session_ids) ? r.possible_session_ids.filter(isUuid) : [];
  return { exactSessionId: isUuid(r.exact_session_id) ? r.exact_session_id : null, possibleSessionIds: possible };
}

export async function fingerprintOf(identity: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(identity).buffer as ArrayBuffer);
}

/** Builds the payload and stamps it with the fingerprint of exactly the series it will store. */
export async function preparePayload(
  result: ScorecardResult,
  classified: ClassifiedScorecard,
  classification: ClassificationInput,
  options: ImportOptions,
  collection?: { source: PayloadSource },
): Promise<BuildResult> {
  const built = buildFinalizePayload(result, classified, classification, options, '', collection);
  if (!built.ok) return built;
  const fingerprint = await fingerprintOf(resultIdentity(result, classification, built.payload.series));
  return { ...built, payload: { ...built.payload, result_fingerprint: fingerprint } };
}

export async function findDuplicates(backend: ImportBackend, fileSha256: string, fingerprint: string): Promise<DuplicateCheck | null> {
  const { data, error } = await backend.rpc('scorecard_import_find_duplicates', {
    p_file_sha256: fileSha256,
    p_result_fingerprint: fingerprint,
  });
  return error ? null : parseDuplicateCheck(data);
}

export type ImportOutcome =
  | { ok: true; sessionId: string; alreadyImported: boolean }
  | { ok: false; duplicateSessionId: string | null; message: string };

const MESSAGES: [RegExp, string][] = [
  [/not_authenticated/, 'Du må være logget inn.'],
  [/feature_disabled/, 'AI-Resultatimport er slått av akkurat nå.'],
  [/not_allowed/, 'Du har ikke tilgang til import av gravlapp.'],
  [/idempotency_conflict/, 'Importen ble startet med et annet bilde. Start importen på nytt.'],
  [/file_missing/, 'Originalbildet ble ikke lagret. Prøv igjen.'],
  [/not_confirmed/, 'Resultatet må bekreftes før det lagres.'],
  [/invalid_reference: weapon/, 'Valgt våpen finnes ikke blant dine våpen.'],
  [/invalid_reference: session/, 'Økten finnes ikke blant dine økter.'],
  [/session_state/, 'Økten har feil status for dette valget. Aktive økter suppleres fra den aktive økten, lagrede fra historikken.'],
  [/duplicate_image/, 'Et av bildene er allerede brukt i en annen lagret import. Fjern det og prøv igjen.'],
  [/limit_images/, 'Du har nådd maks antall bilder for én import.'],
  [/limit_bytes/, 'Bildene er til sammen for store for én import. Fjern et bilde eller bruk mindre bilder.'],
  [/image_not_found/, 'Bildet finnes ikke lenger i importen.'],
  [/original_shot_number/, 'To skudd har samme originalnummer i én serie. Kontroller skuddnumrene.'],
  [/totals_mismatch|series_sum_mismatch|shot_count_mismatch/, 'Summene stemmer ikke med skuddene. Kontroller seriene.'],
  [/invalid_shot_in_counting_series/, 'En tellende serie har ugyldige skudd. Rett dem først.'],
  [/no_counting_series/, 'Ingen serier er plassert i programmet.'],
  [/duplicate key|scorecard_imports_user_sha_completed/, 'Denne gravlappen er allerede importert.'],
  [/invalid_payload/, 'Serveren godtok ikke resultatet. Kontroller verdiene og prøv igjen.'],
  [/import_not_pending|import_not_found/, 'Importen er ikke lenger aktiv. Start importen på nytt.'],
];

export function importErrorMessage(raw: string): string {
  return MESSAGES.find(([re]) => re.test(raw))?.[1] ?? 'Lagringen feilet. Ingenting ble lagret – prøv igjen.';
}

const alreadyExists = (e: { message: string; statusCode?: string | number }) =>
  String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message);

export interface ImportRequest {
  image: LabImage;
  lab: LabResult;
  payload: FinalizePayload;
  /** One key per confirmed result; reused on every retry so nothing is created twice. */
  idempotencyKey: string;
}

export async function runScorecardImport(backend: ImportBackend, req: ImportRequest): Promise<ImportOutcome> {
  const { image, lab, payload, idempotencyKey } = req;
  const fail = (message: string, duplicateSessionId: string | null = null): ImportOutcome => ({ ok: false, duplicateSessionId, message });

  if (lab.boundImageSha256 !== image.info.sha256) return fail('Resultatet hører ikke til dette bildet.');
  const basic = checkImageFile({ type: image.info.type, size: image.info.sizeBytes });
  if (!basic.ok) return fail(basic.message);
  const signature = await checkImageSignature(image.file, image.info.type);
  if (!signature.ok) return fail(signature.message);

  const begin = await backend.rpc('scorecard_import_begin', {
    p_idempotency_key: idempotencyKey,
    p_file_sha256: image.info.sha256,
    p_original_filename: (image.info.name || 'gravlapp').slice(0, 255),
    p_mime_type: image.info.type,
    p_file_size_bytes: image.info.sizeBytes,
    p_source_system: lab.original.vendor,
    p_ai_model: lab.origin === 'ai' ? lab.original.source.model : null,
    p_prompt_version: lab.origin === 'ai' ? lab.promptVersion : null,
    p_reading_schema_version: READING_SCHEMA_VERSION,
    p_original_reading: lab.original,
  });
  if (begin.error) return fail(importErrorMessage(begin.error.message));
  const b = (begin.data ?? {}) as { import_id?: unknown; status?: unknown; storage_path?: unknown; training_session_id?: unknown };
  if (b.status === 'duplicate_file') return fail('Denne gravlappen er allerede importert.', isUuid(b.training_session_id) ? b.training_session_id : null);
  if (b.status === 'completed' && isUuid(b.training_session_id)) return { ok: true, sessionId: b.training_session_id, alreadyImported: true };
  if (b.status !== 'pending' || !isUuid(b.import_id) || typeof b.storage_path !== 'string') return fail('Uventet svar fra serveren.');
  const importId = b.import_id;

  const markFailed = (reason: string) => backend.rpc('scorecard_import_mark_failed', { p_import_id: importId, p_reason: reason });

  const upload = await backend.upload(b.storage_path, image.file, image.info.type);
  if (upload.error && !alreadyExists(upload.error)) {
    await markFailed('upload_failed');
    return fail('Originalbildet kunne ikke lagres. Ingenting ble lagret – prøv igjen.');
  }

  const fin = await backend.rpc('scorecard_import_finalize', { p_import_id: importId, p_payload: payload });
  if (fin.error) {
    await markFailed('finalize_failed');
    return fail(importErrorMessage(fin.error.message));
  }
  const f = (fin.data ?? {}) as { status?: unknown; training_session_id?: unknown };
  if (f.status !== 'completed' || !isUuid(f.training_session_id)) return fail('Uventet svar fra serveren.');
  return { ok: true, sessionId: f.training_session_id, alreadyImported: false };
}

export type SessionImport = Pick<
  ScorecardImportRow,
  | 'id'
  | 'source_system'
  | 'original_filename'
  | 'storage_path'
  | 'ai_model'
  | 'prompt_version'
  | 'program_id'
  | 'rule_version'
  | 'rule_revision'
  | 'program_snapshot'
  | 'original_reading'
  | 'confirmed_result'
  | 'classification'
  | 'imported_at'
  | 'confirmed_at'
  | 'shot_logging_status'
  | 'import_kind'
  | 'source_type'
  | 'source_id'
>;

const IMPORT_COLUMNS =
  'id, source_system, original_filename, storage_path, ai_model, prompt_version, program_id, rule_version, rule_revision, program_snapshot, original_reading, confirmed_result, classification, imported_at, confirmed_at, shot_logging_status, import_kind, source_type, source_id';

/** Reads the server flag (readable by signed-in users). Only decides whether entry points are shown. */
export async function isScorecardImportEnabled(): Promise<boolean> {
  const { data, error } = await supabase.rpc('scorecard_import_access');
  const access = data as { enabled?: unknown; allowed?: unknown } | null;
  return !error && access?.enabled === true && access.allowed === true;
}

export interface SessionSources {
  imports: SessionImportSummary[];
  images: StoredSourceImage[];
}

/** All completed imports of a session (first import plus supplements) and their stored originals. */
export async function getSessionSources(sessionId: string): Promise<{ data: SessionSources; error: string | null }> {
  const empty = { imports: [], images: [] };
  const { data, error } = await supabase
    .from('scorecard_imports')
    .select('id, storage_path, original_filename, confirmed_at, import_kind, import_mode, source_type, source_id, source_system')
    .eq('training_session_id', sessionId)
    .eq('status', 'completed')
    .order('confirmed_at', { ascending: true });
  if (error) return { data: empty, error: 'Importinformasjonen kunne ikke hentes.' };
  const imports = (data ?? []) as SessionImportSummary[];
  if (imports.length === 0) return { data: empty, error: null };
  const img = await supabase
    .from('scorecard_source_images')
    .select('id, import_id, image_order, storage_path, original_filename')
    .in('import_id', imports.map((i) => i.id))
    .order('image_order');
  if (img.error) return { data: { imports, images: [] }, error: 'Originalbildene kunne ikke hentes.' };
  return { data: { imports, images: (img.data ?? []) as StoredSourceImage[] }, error: null };
}

/** The import that created the session. Supplements are listed separately and never replace it. */
export async function getSessionImport(primaryId: string): Promise<{ data: SessionImport | null; error: string | null }> {
  const { data, error } = await supabase.from('scorecard_imports').select(IMPORT_COLUMNS).eq('id', primaryId).eq('status', 'completed').maybeSingle();
  if (error) return { data: null, error: 'Importinformasjonen kunne ikke hentes.' };
  return { data: data as SessionImport | null, error: null };
}

export async function getShotsForSeries(seriesIds: string[]): Promise<{ data: TrainingShotRow[]; error: string | null }> {
  if (seriesIds.length === 0) return { data: [], error: null };
  const { data, error } = await supabase
    .from('training_shots')
    .select('*')
    .in('training_series_id', seriesIds)
    .order('shot_number');
  if (error) return { data: [], error: 'Skuddene kunne ikke hentes.' };
  return { data: (data ?? []) as TrainingShotRow[], error: null };
}

/** Short-lived; never stored. Storage policies decide whether the caller may read the file. */
export async function signedOriginalUrl(storagePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(SCORECARD_BUCKET).createSignedUrl(storagePath, SIGNED_URL_SECONDS);
  return error || !data?.signedUrl ? null : data.signedUrl;
}
