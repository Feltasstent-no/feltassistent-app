import type { ScorecardEventType, ScorecardPosition, ScorecardVendor, ShotDirection } from '../../lib/scorecard/types';

export const VENDOR_LABELS: Record<ScorecardVendor, string> = {
  megalink: 'Megalink',
  kongsberg: 'Kongsberg Target Systems',
  unknown: 'Ukjent',
};

export const EVENT_TYPE_LABELS: Record<ScorecardEventType, string> = {
  competition: 'Stevne',
  training: 'Trening',
  unknown: 'Ukjent',
};

export const POSITION_LABELS: Record<ScorecardPosition, string> = {
  prone: 'Liggende',
  standing: 'Stående',
  kneeling: 'Knestående',
  unknown: 'Ukjent',
};

export const DIRECTION_OPTIONS: { value: ShotDirection; label: string }[] = [
  { value: 'C', label: '● Sentrum' },
  { value: 'N', label: '↑ Høy' },
  { value: 'NE', label: '↗ Høy høyre' },
  { value: 'E', label: '→ Høyre' },
  { value: 'SE', label: '↘ Lav høyre' },
  { value: 'S', label: '↓ Lav' },
  { value: 'SW', label: '↙ Lav venstre' },
  { value: 'W', label: '← Venstre' },
  { value: 'NW', label: '↖ Høy venstre' },
];

export const inputClass =
  'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition';

export function parseCountInput(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
