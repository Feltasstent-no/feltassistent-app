import { useEffect } from 'react';
import { ExternalLink, Radio, X } from 'lucide-react';
import { EXTERNAL_LINK_PROPS, LIVE_PROVIDERS } from '../../lib/stevneportal-links';

/** Lets the user pick the scoring system used at the range; the live page opens in the browser. */
export function LiveProviderDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="live-title" className="w-full max-w-md rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
              <Radio className="w-5 h-5 text-blue-700" />
            </div>
            <div>
              <h2 id="live-title" className="font-semibold text-slate-900">Livevisning</h2>
              <p className="text-xs text-slate-600">Velg skivesystemet banen bruker.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Lukk" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition">
            <X className="w-5 h-5" />
          </button>
        </div>
        <ul className="p-5 space-y-2">
          {LIVE_PROVIDERS.map((p) => (
            <li key={p.id}>
              <a
                href={p.url}
                {...EXTERNAL_LINK_PROPS}
                onClick={onClose}
                className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 hover:border-blue-500 hover:bg-blue-50 transition"
              >
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{p.title}</span>
                  <span className="block text-xs text-slate-600">{p.description}</span>
                </span>
                <ExternalLink className="w-4 h-4 text-slate-500 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
        <p className="px-5 pb-5 text-[11px] text-slate-500">Åpnes i nettleseren. Feltassistenten logger ikke inn og henter ikke data fra sidene.</p>
      </div>
    </div>
  );
}
