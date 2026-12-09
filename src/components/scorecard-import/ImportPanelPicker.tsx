import { useState } from 'react';
import { Check, Users } from 'lucide-react';
import type { ScorecardResult, TargetRegion } from '../../lib/scorecard/types';

interface Props {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  panels: ScorecardResult[];
  onChoose: (panel: ScorecardResult) => void;
  onCancel: () => void;
}

function PanelCrop({ url, region, aspect }: { url: string; region: TargetRegion | null; aspect: number }) {
  if (!region) {
    return <div className="aspect-[4/3] rounded-lg bg-slate-100 flex items-center justify-center text-xs text-slate-500">Utsnitt ikke funnet</div>;
  }
  return (
    <div className="relative overflow-hidden rounded-lg bg-slate-900" style={{ aspectRatio: `${(region.w * aspect) / region.h}` }}>
      <img
        src={url}
        alt=""
        className="absolute max-w-none select-none pointer-events-none"
        style={{ width: `${100 / region.w}%`, left: `${(-region.x / region.w) * 100}%`, top: `${(-region.y / region.h) * 100}%` }}
      />
    </div>
  );
}

const valueOf = (total: number | null, inner: number | null) => (total === null ? '–' : inner === null ? `${total}` : `${total}/${inner}`);

/** The user picks their own panel; nothing is selected automatically and the other panels are discarded. */
export function ImportPanelPicker({ imageUrl, imageWidth, imageHeight, panels, onChoose, onCancel }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const aspect = imageWidth > 0 && imageHeight > 0 ? imageWidth / imageHeight : 4 / 3;

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4" aria-labelledby="panel-picker-title">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-sky-100 flex items-center justify-center shrink-0">
          <Users className="w-5 h-5 text-sky-700" />
        </div>
        <div>
          <h2 id="panel-picker-title" className="font-semibold text-slate-900">Bildet viser {panels.length} skyttere</h2>
          <p className="text-sm text-slate-600">Velg ditt eget resultat. Bare det valgte panelet tas med videre; de andre lagres ikke.</p>
        </div>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {panels.map((p, i) => {
          const info = p.panel;
          const active = selected === i;
          return (
            <li key={info?.index ?? i}>
              <button
                type="button"
                onClick={() => setSelected(i)}
                aria-pressed={active}
                className={`w-full text-left rounded-xl border p-3 space-y-2 transition ${
                  active ? 'border-emerald-500 ring-2 ring-emerald-200 bg-emerald-50/50' : 'border-slate-200 hover:border-slate-400'
                }`}
              >
                <PanelCrop url={imageUrl} region={info?.region ?? null} aspect={aspect} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{info?.shooterName || p.metadata.shooterName || 'Navn ikke vist'}</p>
                    <p className="text-xs text-slate-600">
                      Skive {info?.targetNumber ?? '–'} · Klasse {info?.shooterClass || p.metadata.shooterClass || '–'}
                      {info?.seriesProgram ? ` · ${info.seriesProgram}` : ''}
                    </p>
                  </div>
                  {active && <Check className="w-5 h-5 text-emerald-600 shrink-0" />}
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-500">{info?.visibleSeriesLabel || 'Synlig serie'}</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">{valueOf(info?.visibleTotal ?? null, info?.visibleInnerTens ?? null)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Akkumulert</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">{valueOf(info?.accumulatedTotal ?? null, info?.accumulatedInnerTens ?? null)}</dd>
                  </div>
                </dl>
                {info?.uncertain && <p className="text-xs text-amber-700">Panelet er usikkert avlest.</p>}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 transition">
          Avbryt
        </button>
        <button
          type="button"
          disabled={selected === null}
          onClick={() => selected !== null && onChoose(panels[selected])}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
        >
          Bruk valgt resultat
        </button>
      </div>
    </section>
  );
}
