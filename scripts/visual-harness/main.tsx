// Visual check page (docs only): renders the app's real series overview and large target view with
// constructed example series. Not part of the app build. Query: ?view=grid|viewer&src=gravlapp|monitor&series=<id>&theme=light|dark&select=<shot>
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { ScorecardSeriesGrid } from '../../src/components/scorecard-lab/ScorecardSeriesGrid';
import { ScorecardSeriesViewer } from '../../src/components/scorecard-lab/ScorecardSeriesViewer';
import { createEmptyScorecard, createSeries, createShot } from '../../src/lib/scorecard/factory';
import { classifyScorecard } from '../../src/lib/scorecard/program';
import type { ScorecardResult, ShotDirection } from '../../src/lib/scorecard/types';

type Src = 'gravlapp' | 'monitor';
const q = new URLSearchParams(location.search);
const src = (q.get('src') ?? 'gravlapp') as Src;
document.documentElement.classList.add(q.get('theme') === 'dark' ? 'dark' : 'light');

// Gravlapp (Megalink) writes «*.7» / «X.3»; the monitor (Kongsberg) writes «*10.7» / «10.3».
const note = (v: string) => {
  if (src === 'gravlapp') return v;
  if (v.startsWith('*.')) return `*10${v.slice(1)}`;
  if (v.startsWith('X.')) return `10${v.slice(1)}`;
  return v;
};
const shot = (v: string, d: ShotDirection | null) => ({ ...createShot(note(v)), direction: d });
const ALL: ShotDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const PLAN: { id: string; label: string; shots: ReturnType<typeof shot>[] }[] = [
  { id: 's524', label: 'Serie 1 · 52,4', shots: [shot('X.3', 'S'), shot('*.7', 'NW'), shot('*.6', 'NE'), shot('X.3', 'W'), shot('*.5', 'SW')] },
  { id: 'sinner', label: 'Serie 2 · innertiere', shots: ALL.map((d, i) => shot(`*.${5 + (i % 5)}`, d)) },
  { id: 'soverlap', label: 'Serie 3 · overlapp', shots: [shot('9.3', 'E'), shot('9.3', 'E'), shot('9.3', 'E'), shot('X.2', 'N'), shot('X.2', 'N')] },
  { id: 'spartial', label: 'Serie 4 · delvis overlapp', shots: [shot('9.3', 'E'), shot('9.3', 'E'), shot('9.2', 'E'), shot('9.4', 'E'), shot('9.3', 'NE'), shot('X.1', 'E'), shot('X.0', 'E')] },
  { id: 'snodir', label: 'Serie 5 · uten retning', shots: [shot('9.4', null), shot('*.7', null), shot('X.5', 'C'), shot('10', null), shot('8.6', 'SE')] },
  { id: 'snodec', label: 'Serie 6 · uten desimal', shots: [shot('9', 'W'), shot('10', 'N'), shot('*', 'E'), shot('8', 'S'), shot('9', 'W')] },
  { id: 'smany', label: 'Serie 7 · 15 skudd', shots: Array.from({ length: 15 }, (_, i) => shot(['X.4', '9.7', '*.6', '9.2', 'X.0'][i % 5], ALL[(i * 3) % 8])) },
  { id: 'sident5', label: 'Serie 8 · 5 i samme hull', shots: Array.from({ length: 5 }, () => shot('X.4', 'SW')) },
  { id: 'sident10', label: 'Serie 9 · 10 i samme hull', shots: Array.from({ length: 10 }, () => shot('9.3', 'E')) },
];

const result: ScorecardResult = {
  ...createEmptyScorecard(),
  vendor: src === 'gravlapp' ? 'megalink' : 'kongsberg',
  series: PLAN.map((p, n) => ({ ...createSeries('counting', p.label), id: p.id, seriesNumber: n + 1, shots: p.shots.map((s, i) => ({ ...s, shotNumber: i + 1 })) })),
};
const classified = classifyScorecard(result, { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} });

function Page() {
  const title = src === 'gravlapp' ? 'Resultatimport fra gravlapp (Megalink)' : 'Resultatimport fra monitorbilde (Kongsberg)';
  if (q.get('view') === 'viewer') {
    return (
      <ScorecardSeriesViewer
        series={result.series}
        classified={classified}
        image={null}
        crops={{}}
        initialSeriesId={q.get('series') ?? 's524'}
        suspended={false}
        onClose={() => {}}
      />
    );
  }
  return (
    <div className="min-h-screen p-4 sm:p-8" style={{ background: 'var(--bg-page, var(--bg-base))' }}>
      <div className="max-w-5xl mx-auto">
        <ScorecardSeriesGrid series={result.series} classified={classified} image={null} crops={{}} onOpen={() => {}} title={title} />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);

// ?select=N clicks shot N once rendered, the same way a user would.
const pick = q.get('select');
if (pick) setTimeout(() => document.querySelector(`[aria-label^="Skudd ${pick}:"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), 300);
