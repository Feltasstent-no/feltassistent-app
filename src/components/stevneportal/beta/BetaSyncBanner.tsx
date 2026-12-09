import { AlertTriangle, CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { describeSyncState, formatDateTime, type DfsMyStatus, type NoticeTone } from '../../../lib/dfs/beta-service';

const STYLE: Record<NoticeTone, { box: string; icon: typeof Info }> = {
  info: { box: 'border-slate-200 bg-slate-50 text-slate-800', icon: Info },
  ok: { box: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: CheckCircle2 },
  warning: { box: 'border-amber-200 bg-amber-50 text-amber-900', icon: AlertTriangle },
  error: { box: 'border-red-200 bg-red-50 text-red-900', icon: XCircle },
};

export function BetaSyncBanner({ status, failed }: { status: DfsMyStatus | null; failed: boolean }) {
  if (failed || !status) {
    return (
      <div className={`rounded-xl border p-4 ${STYLE.error.box}`}>
        <p className="flex items-center gap-2 text-sm font-semibold"><XCircle className="w-4 h-4" /> Kunne ikke hente synkroniseringsstatus</p>
        <p className="text-xs mt-1 opacity-90">Vi vet ikke hvor oppdatert opplysningene er. Sjekk alltid Mitt DFS før stevnet.</p>
      </div>
    );
  }
  const n = describeSyncState(status, new Date());
  const { box, icon: Icon } = STYLE[n.tone];
  return (
    <div className={`rounded-xl border p-4 ${box}`}>
      <p className="flex items-center gap-2 text-sm font-semibold"><Icon className="w-4 h-4" /> {n.title}</p>
      <p className="text-xs mt-1 opacity-90">{n.text}</p>
      <p className="flex items-center gap-1.5 text-xs mt-2 opacity-80">
        <Clock className="w-3.5 h-3.5" /> Sist vellykkede synkronisering: {status.lastSuccessAt ? formatDateTime(status.lastSuccessAt) : 'ingen ennå'}
      </p>
    </div>
  );
}
