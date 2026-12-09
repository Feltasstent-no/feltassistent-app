/*
 * P3-A.5 §4/§5: plain-language labels for stored DFS change notices. A label is derived only from what the server
 * recorded (kind + changed fields); nothing is guessed. Unknown kinds fall back to a neutral «Endring».
 */

export type ChangeTone = 'new' | 'changed' | 'warning' | 'danger' | 'neutral';

export interface ChangeLabel {
  text: string;
  tone: ChangeTone;
}

const FIELD_LABEL: Record<string, string> = {
  time: 'Endret skytetid',
  targetNumber: 'Endret skive',
  relayOrder: 'Endret lag',
  className: 'Endret klasse',
};

export const IDENTITY_CONFLICT_LABEL: ChangeLabel = { text: 'Identitetskonflikt', tone: 'danger' };

export function changeLabels(kind: string, fields: unknown): ChangeLabel[] {
  switch (kind) {
    case 'new':
      return [{ text: 'Ny påmelding', tone: 'new' }];
    case 'updated': {
      const list = Array.isArray(fields) ? fields.filter((f): f is string => typeof f === 'string') : [];
      const labels = [...new Set(list.map((f) => FIELD_LABEL[f]).filter((x): x is string => !!x))];
      return labels.length ? labels.map((text) => ({ text, tone: 'changed' as const })) : [{ text: 'Endret påmelding', tone: 'changed' }];
    }
    case 'reconcile':
      return [{ text: 'Mulig endret stevnedag', tone: 'warning' }];
    case 'possibly_missing':
      return [{ text: 'Mulig tilbaketrekking', tone: 'warning' }];
    case 'event_canceled':
      return [{ text: 'Avlyst stevne', tone: 'danger' }];
    case 'reappeared':
      return [{ text: 'Funnet igjen', tone: 'neutral' }];
    default:
      return [{ text: 'Endring', tone: 'neutral' }];
  }
}

/** Labels per registration for unseen notices; identity conflicts are added from the registration itself. */
export function labelsByRegistration(
  changes: { registration_id: string | null; kind: string; fields?: unknown }[],
  identityConflict: (registrationId: string) => boolean,
): Map<string, ChangeLabel[]> {
  const out = new Map<string, ChangeLabel[]>();
  for (const c of changes) {
    if (!c.registration_id) continue;
    const list = out.get(c.registration_id) ?? [];
    for (const l of changeLabels(c.kind, c.fields)) if (!list.some((x) => x.text === l.text)) list.push(l);
    out.set(c.registration_id, list);
  }
  for (const [id, list] of out) if (identityConflict(id) && !list.some((l) => l.text === IDENTITY_CONFLICT_LABEL.text)) list.push(IDENTITY_CONFLICT_LABEL);
  return out;
}

export const CHANGE_TONE_CLASS: Record<ChangeTone, string> = {
  new: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  changed: 'bg-blue-50 text-blue-800 border-blue-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-red-50 text-red-800 border-red-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const SYNCED_SOURCE_LABEL = 'Synkronisert fra DFS';
