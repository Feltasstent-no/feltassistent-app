import { supabase } from './supabase';
import { sessionTotals, type TotalsSeries } from './session-totals';
import { calendarDay } from './scorecard/import-metadata';
import type { TrainingSession, Weapon } from '../types/database';

export type SessionType = TrainingSession['session_type'];

export interface SessionEditDraft {
  title: string;
  sessionDate: string;
  sessionType: SessionType;
  weaponId: string | null;
  notes: string;
}

export interface SessionEditPlan {
  ok: boolean;
  errors: string[];
  update: Partial<Pick<TrainingSession, 'title' | 'session_date' | 'session_type' | 'weapon_id' | 'barrel_id' | 'notes'>>;
  typeChanged: boolean;
  weaponChanged: boolean;
}

const FOCUS_SOURCE: Record<SessionType, string> = { training: 'trening', range_match: 'bane' };

export function draftFromSession(session: TrainingSession): SessionEditDraft {
  return {
    title: session.title,
    sessionDate: session.session_date,
    sessionType: session.session_type === 'range_match' ? 'range_match' : 'training',
    weaponId: session.weapon_id,
    notes: session.notes ?? '',
  };
}

/** Only metadata columns; series, shots, imports, sources and logs are never part of an edit. */
export function planSessionEdit(session: TrainingSession, draft: SessionEditDraft, ownWeapons: Pick<Weapon, 'id'>[]): SessionEditPlan {
  const errors: string[] = [];
  const title = draft.title.trim();
  if (!title) errors.push('Tittelen kan ikke være tom.');
  const day = calendarDay(draft.sessionDate);
  if (!day) errors.push('Velg en gyldig dato.');
  if (draft.sessionType !== 'training' && draft.sessionType !== 'range_match') errors.push('Ukjent økttype.');
  const weaponChanged = (draft.weaponId ?? null) !== (session.weapon_id ?? null);
  if (weaponChanged && draft.weaponId && !ownWeapons.some((w) => w.id === draft.weaponId)) errors.push('Våpenet finnes ikke i våpenlisten din.');

  const update: SessionEditPlan['update'] = {};
  if (title && title !== session.title) update.title = title;
  if (day && day !== session.session_date) update.session_date = day;
  const typeChanged = draft.sessionType !== session.session_type;
  if (typeChanged) update.session_type = draft.sessionType;
  if (weaponChanged) {
    update.weapon_id = draft.weaponId ?? null;
    // A barrel belongs to the previous weapon and would be wrong for the new one.
    if (session.barrel_id) update.barrel_id = null;
  }
  const notes = draft.notes.trim() || null;
  if (notes !== (session.notes ?? null)) update.notes = notes;

  return { ok: errors.length === 0, errors, update, typeChanged, weaponChanged };
}

/** Maximum and percentage follow the session type; the stored score, shots and inner tens stay untouched. */
export function typeChangeTotals(session: Pick<TrainingSession, 'total_score' | 'status'>, series: TotalsSeries[], toType: SessionType) {
  if (session.status !== 'completed') return null;
  const { maxScorePossible } = sessionTotals(series, toType === 'range_match');
  return {
    max_score_possible: maxScorePossible,
    score_percentage: maxScorePossible ? (session.total_score / maxScorePossible) * 100 : null,
  };
}

/** A focus point created from the session's notes follows its type and title. */
export function focusPointPatch(plan: SessionEditPlan): { source_type?: string; source_name?: string } | null {
  const patch: { source_type?: string; source_name?: string } = {};
  if (plan.update.session_type) patch.source_type = FOCUS_SOURCE[plan.update.session_type];
  if (plan.update.title) patch.source_name = plan.update.title;
  return Object.keys(patch).length ? patch : null;
}

export type SessionEditOutcome = { ok: true; session: TrainingSession; warning?: string } | { ok: false; message: string };

export async function saveSessionEdit(session: TrainingSession, plan: SessionEditPlan): Promise<SessionEditOutcome> {
  if (!plan.ok) return { ok: false, message: plan.errors[0] };
  if (Object.keys(plan.update).length === 0) return { ok: true, session };

  let totals: ReturnType<typeof typeChangeTotals> = null;
  if (plan.typeChanged && plan.update.session_type) {
    const { data: series, error } = await supabase
      .from('training_series')
      .select('shot_count, score, inner_hits, series_role, shot_count_known')
      .eq('session_id', session.id);
    if (error || !series) return { ok: false, message: 'Kunne ikke hente seriene for økten.' };
    totals = typeChangeTotals(session, series, plan.update.session_type);
  }

  const { data, error } = await supabase
    .from('training_sessions')
    .update({ ...plan.update, ...totals })
    .eq('id', session.id)
    .eq('user_id', session.user_id)
    .select('*')
    .maybeSingle();
  if (error) return { ok: false, message: 'Endringene kunne ikke lagres.' };
  if (!data) return { ok: false, message: 'Økten ble ikke funnet eller tilhører ikke deg.' };

  const focus = focusPointPatch(plan);
  if (focus) {
    const { error: focusError } = await supabase
      .from('focus_points')
      .update(focus)
      .eq('user_id', session.user_id)
      .eq('source_id', session.id)
      .eq('source_type', FOCUS_SOURCE[session.session_type]);
    if (focusError) return { ok: true, session: data as TrainingSession, warning: 'Økten er lagret, men fokuspunktet kunne ikke oppdateres.' };
  }
  return { ok: true, session: data as TrainingSession };
}
