import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronRight, ExternalLink, Radio, Trophy } from 'lucide-react';
import { EXTERNAL_LINK_PROPS, RESULTATER, STEVNEINFO } from '../../lib/stevneportal-links';
import type { DfsRegistration } from '../../lib/dfs/types';
import { LiveProviderDialog } from './LiveProviderDialog';
import { NextEventPreview } from './NextEventPreview';

const shortcut = 'flex items-center justify-center gap-1.5 rounded-lg bg-white/80 border border-blue-200 px-2 py-2 text-xs font-semibold text-blue-800 hover:bg-white hover:border-blue-400 transition';

/** Without `next` the tile stays compact; the dashboard passes it only for active DFS Beta users. */
export function StevneportalTile({ next = null, moreCount = 0 }: { next?: DfsRegistration | null; moreCount?: number } = {}) {
  const navigate = useNavigate();
  const [liveOpen, setLiveOpen] = useState(false);

  return (
    <div className="bg-blue-50 border-2 border-blue-200 hover:border-blue-500 rounded-xl p-4 sm:p-6 transition">
      <button type="button" onClick={() => navigate('/stevneportal')} className="w-full text-left group">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-7 h-7 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-bold text-slate-900 mb-1">Stevneportal</h3>
            <p className="text-sm text-slate-600">Påmelding, livevisning og resultater</p>
          </div>
          <ChevronRight className="w-5 h-5 text-blue-700 group-hover:translate-x-0.5 transition" />
        </div>
      </button>
      {next && (
        <button type="button" onClick={() => navigate('/stevneportal/mine', { state: { from: '/match' } })} className="block w-full text-left hover:opacity-90 transition">
          <NextEventPreview registration={next} moreCount={moreCount} />
        </button>
      )}
      <div className="grid grid-cols-3 gap-2 mt-4">
        <a href={STEVNEINFO.url} {...EXTERNAL_LINK_PROPS} className={shortcut}>
          <CalendarDays className="w-3.5 h-3.5" /> Stevneinfo
        </a>
        <button type="button" onClick={() => setLiveOpen(true)} className={shortcut}>
          <Radio className="w-3.5 h-3.5" /> Livevisning
        </button>
        <a href={RESULTATER.url} {...EXTERNAL_LINK_PROPS} className={shortcut}>
          <Trophy className="w-3.5 h-3.5" /> Resultater
        </a>
      </div>
      <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
        <ExternalLink className="w-3 h-3" /> Snarveiene åpnes i nettleseren.
      </p>
      {liveOpen && <LiveProviderDialog onClose={() => setLiveOpen(false)} />}
    </div>
  );
}
