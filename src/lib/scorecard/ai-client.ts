import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { parseAnalyzeEnvelope, type AnalyzeEnvelopeResult } from './ai-contract';
import { checkImageForAi } from './image-file';
import type { LabImage } from './lab-session';

/** Known models in display order. The server's SCORECARD_MODEL_PRICING allowlist decides what is offered. */
export const SCORECARD_AI_MODELS = ['gpt-6.1-terra', 'gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.2-astra'] as const;

/** Server models only, known ones in a fixed order with Terra (default) first. */
export function orderServerModels<T extends { model: string }>(models: T[]): T[] {
  const rank = (m: string) => {
    const i = (SCORECARD_AI_MODELS as readonly string[]).indexOf(m);
    return i < 0 ? SCORECARD_AI_MODELS.length : i;
  };
  return [...models].sort((a, b) => rank(a.model) - rank(b.model) || a.model.localeCompare(b.model));
}

export interface AiClientConfig {
  enabled: boolean;
}

/** AI stays off in the app unless VITE_SCORECARD_AI_ENABLED is "true"; the server has its own switch. */
export function getAiClientConfig(): AiClientConfig {
  return { enabled: import.meta.env.VITE_SCORECARD_AI_ENABLED === 'true' };
}

export interface ServerModelPrice {
  model: string;
  input: number;
  cachedInput: number;
  output: number;
}

export interface PromptVersionOption {
  id: string;
  label: string;
}

export interface ServerStatus {
  enabled: boolean;
  hasApiKey: boolean;
  /** Server allowlist, ordered with the default model first. */
  models: ServerModelPrice[];
  promptVersions: PromptVersionOption[];
  defaultPromptVersion: string;
}

async function errorBody(error: unknown): Promise<unknown> {
  if (error instanceof FunctionsHttpError) return error.context.json().catch(() => null);
  return null;
}

export function parseServerStatus(raw: unknown): ServerStatus | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = (raw as { status?: unknown }).status as Record<string, unknown> | undefined;
  if (!s || typeof s.enabled !== 'boolean' || typeof s.hasApiKey !== 'boolean' || !Array.isArray(s.models)) return null;
  const models = s.models.filter(
    (m): m is ServerModelPrice =>
      typeof m?.model === 'string' &&
      typeof m.input === 'number' &&
      typeof m.cachedInput === 'number' &&
      typeof m.output === 'number',
  );
  const promptVersions = Array.isArray(s.promptVersions)
    ? s.promptVersions.filter(
        (p): p is PromptVersionOption => typeof p?.id === 'string' && typeof p.label === 'string',
      )
    : [];
  const versions = promptVersions.length > 0 ? promptVersions : [{ id: 'v1', label: 'v1 – baseline' }];
  const defaultPromptVersion =
    typeof s.defaultPromptVersion === 'string' && versions.some((v) => v.id === s.defaultPromptVersion)
      ? s.defaultPromptVersion
      : versions[0].id;
  return {
    enabled: s.enabled,
    hasApiKey: s.hasApiKey,
    models: orderServerModels(models),
    promptVersions: versions,
    defaultPromptVersion,
  };
}

/** Reads the server configuration. Makes no AI call. */
export async function fetchScorecardServerStatus(): Promise<{ ok: true; status: ServerStatus } | { ok: false; error: string }> {
  const { data, error } = await supabase.functions.invoke('scorecard-analyze', { body: { action: 'status' } });
  if (error) {
    const body = (await errorBody(error)) as { error?: unknown } | null;
    return { ok: false, error: typeof body?.error === 'string' ? body.error : 'Kunne ikke nå serveren.' };
  }
  const status = parseServerStatus(data);
  return status ? { ok: true, status } : { ok: false, error: 'Uventet svar fra serveren.' };
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      const comma = url.indexOf(',');
      if (comma < 0) reject(new Error('Bildet kunne ikke kodes.'));
      else resolve(url.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error('Bildet kunne ikke leses.'));
    reader.readAsDataURL(blob);
  });
}

export interface ImportServerStatus {
  enabled: boolean;
  dailyLimit: number;
}

/** Ordinary import status: database flag and daily limit. No models, prices or AI call. */
export async function fetchImportStatus(): Promise<{ ok: true; status: ImportServerStatus } | { ok: false; error: string }> {
  const { data, error } = await supabase.functions.invoke('scorecard-analyze', { body: { mode: 'user', action: 'status' } });
  if (error) {
    const body = (await errorBody(error)) as { error?: unknown } | null;
    return { ok: false, error: typeof body?.error === 'string' ? body.error : 'Kunne ikke nå serveren.' };
  }
  const s = (data as { status?: { enabled?: unknown; allowed?: unknown; dailyLimit?: unknown } } | null)?.status;
  if (!s || typeof s.enabled !== 'boolean' || typeof s.dailyLimit !== 'number') return { ok: false, error: 'Uventet svar fra serveren.' };
  return { ok: true, status: { enabled: s.enabled && s.allowed !== false, dailyLimit: s.dailyLimit } };
}

/** Admin lab: model and prompt chosen from the server allowlist. Exactly one call, no retries. */
export function analyzeScorecardImage(image: LabImage, model: string, promptVersion: string): Promise<AnalyzeEnvelopeResult> {
  return invokeAnalysis(image, { model, promptVersion });
}

/** Ordinary import: the server picks model and prompt. Exactly one call, no retries. */
export function analyzeForImport(image: LabImage): Promise<AnalyzeEnvelopeResult> {
  return invokeAnalysis(image, { mode: 'user', resultContract: 3 });
}

async function invokeAnalysis(image: LabImage, extra: Record<string, string | number>): Promise<AnalyzeEnvelopeResult> {
  const check = checkImageForAi(image.info);
  if (!check.ok) return { ok: false, errors: [check.message], usage: null };

  let imageBase64: string;
  try {
    imageBase64 = await toBase64(image.file);
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : 'Bildet kunne ikke leses.'], usage: null };
  }

  const { data, error } = await supabase.functions.invoke('scorecard-analyze', {
    body: { ...extra, mimeType: image.info.type, imageBase64 },
  });

  if (error) {
    const parsed = parseAnalyzeEnvelope(await errorBody(error));
    if (!parsed.ok && parsed.errors[0] !== 'Tomt eller ugyldig svar fra serveren.') return parsed;
    return { ok: false, errors: ['Kunne ikke nå AI-tjenesten.'], usage: null };
  }

  return parseAnalyzeEnvelope(data);
}
