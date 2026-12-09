import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, ChevronRight, ImagePlus } from 'lucide-react';
import { isScorecardImportEnabled } from '../../lib/scorecard/import-service';
import { findPendingCollection, type CollectionMode, type PendingCollection } from '../../lib/scorecard/collection-service';

interface Props {
  sessionId: string;
  mode: Extract<CollectionMode, 'supplement_active' | 'supplement_saved'>;
}

/** Compact entry to add result images to a session. Shows unfinished images; never starts a reading. */
export function ResultImageEntry({ sessionId, mode }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState<PendingCollection | null>(null);

  useEffect(() => {
    let cancelled = false;
    isScorecardImportEnabled().then((on) => {
      if (cancelled || !on) return;
      setEnabled(true);
      findPendingCollection(mode, sessionId).then((p) => !cancelled && setPending(p));
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, mode]);

  if (!enabled) return null;
  const started = pending && pending.images > 0;
  const saved = mode === 'supplement_saved';
  const Icon = started || saved ? ImagePlus : Camera;
  const title = saved ? 'Suppler resultat' : started ? 'Legg til resultatbilde' : 'Ta resultatbilde';
  const detail = started
    ? `${pending.images} bilde${pending.images === 1 ? '' : 'r'} · ${pending.analyzed} lest · ikke lagret ennå`
    : saved
      ? 'Legg til bilder av gravlapp, monitor eller livevisning. Bildene leses med AI først når du ber om det.'
      : 'Gravlapp, monitor eller livevisning. Leses med AI først når du ber om det.';

  return (
    <Link
      to={`/training/result-images?mode=${mode}&session=${sessionId}`}
      className={`group mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 transition ${
        saved ? 'border-slate-200 bg-white hover:border-emerald-300' : 'border-emerald-200 bg-emerald-50/60 hover:border-emerald-300 hover:bg-emerald-50'
      }`}
    >
      <span className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center ${saved ? 'bg-emerald-50 text-emerald-700' : 'bg-emerald-600 text-white'}`}>
        <Icon className="w-4 h-4" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-600">{detail}</span>
      </span>
      <ChevronRight className="w-4 h-4 text-slate-400 transition group-hover:translate-x-0.5" />
    </Link>
  );
}
