import { useEffect, useMemo, useReducer, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Hash, PencilLine, Star, Target, X } from 'lucide-react';
import DigitalTarget from '../DigitalTarget';
import type { CropRect, ViewImage } from '../../lib/scorecard/lab-session';
import { displayName, formatSeconds, overviewSections, positionLabel, ROLE_LABELS, type ClassifiedScorecard } from '../../lib/scorecard/program';
import type { ScorecardSeries } from '../../lib/scorecard/types';
import {
  buildTargetView,
  documentationLevel,
  editTargetId,
  formatDecimal,
  preferredViewMode,
  selectedShot,
  viewerReducer,
  viewerStateFor,
  type TargetShotView,
  type ZoomMode,
} from '../../lib/target-display';
import { OriginalCrop, ShotValueList, ViewModeSwitch, ZoomSwitch, directionText } from './ScorecardSeriesViews';

interface Props {
  series: ScorecardSeries[];
  classified: ClassifiedScorecard;
  image: ViewImage | null;
  /** Per-series source image (multi-image import); overrides `image` when given. */
  imageFor?: (seriesId: string) => ViewImage | null;
  /** Further images documenting the series, e.g. the image a direction came from. */
  extraImagesFor?: (seriesId: string) => { label: string; image: ViewImage }[];
  /** Shows «Rediger skudd», leading to the series' existing editing before saving. */
  editable?: boolean;
  /** True when the series has a stored source image, even while it loads; keeps the image option visible. */
  documented?: (seriesId: string) => boolean;
  crops: Record<string, CropRect>;
  initialSeriesId: string;
  /** True while another dialog (crop editor) sits on top and owns the keyboard. */
  suspended: boolean;
  /** Omitted for saved results: the viewer is then read-only. */
  onEditCrop?: (seriesId: string) => void;
  missingImageText?: string;
  /** Reports the series shown, so the caller can keep it after closing. */
  onSeriesChange?: (seriesId: string) => void;
  /** Zoom mode chosen in the overview; changes here are reported back so both stay in step. */
  initialZoom?: ZoomMode;
  onZoomChange?: (zoom: ZoomMode) => void;
  onClose: () => void;
}

export function ScorecardSeriesViewer({ series, classified, image: sharedImage, imageFor, extraImagesFor, editable = false, documented, crops, initialSeriesId, suspended, onEditCrop, missingImageText, onSeriesChange, initialZoom = 'auto', onZoomChange, onClose }: Props) {
  const order = useMemo(() => overviewSections(classified).flatMap((s) => s.items), [classified]);
  const [seriesId, setSeriesId] = useState(initialSeriesId);
  const [shownExtra, setShownExtra] = useState<string | null>(null);
  const imageOf = (id: string) => (imageFor ? imageFor(id) : sharedImage);
  const [state, dispatch] = useReducer(viewerReducer, initialZoom, (zoom) => {
    const first = series.find((s) => s.id === initialSeriesId);
    const hasCrop = !!crops[initialSeriesId] && !!imageOf(initialSeriesId);
    return { ...viewerStateFor(zoom), mode: first ? preferredViewMode(buildTargetView(first.shots), hasCrop) : 'digital' };
  });

  const pos = order.findIndex((c) => c.seriesId === seriesId);
  const current = pos >= 0 ? order[pos] : null;
  const data = series.find((s) => s.id === seriesId) ?? null;
  const view = useMemo(() => buildTargetView(data?.shots ?? []), [data?.shots]);
  const shot = selectedShot(view, state);

  const goSeries = (delta: 1 | -1) => {
    if (order.length === 0) return;
    const next = order[(pos + delta + order.length) % order.length].seriesId;
    setSeriesId(next);
    setShownExtra(null);
    onSeriesChange?.(next);
    dispatch({ type: 'reset_series' });
  };

  useEffect(() => {
    if (suspended) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') dispatch({ type: 'step', delta: 1, count: view.shotCount });
      else if (e.key === 'ArrowLeft') dispatch({ type: 'step', delta: -1, count: view.shotCount });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [suspended, onClose, view.shotCount]);

  useEffect(() => {
    if (!current) onClose();
  }, [current, onClose]);

  if (!current || !data) return null;
  const name = displayName(current, classified);
  const image = imageOf(seriesId);
  const extras = extraImagesFor?.(seriesId) ?? [];
  const extra = extras.find((x) => x.label === shownExtra) ?? (image ? null : extras[0] ?? null);
  const hideOriginal = !image && extras.length === 0 && !onEditCrop && !documented?.(seriesId);
  const mode = hideOriginal && state.mode === 'original' ? 'digital' : state.mode;
  const level = documentationLevel(view);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/70 sm:p-6"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      role="dialog"
      aria-modal="true"
      aria-label={`Serievisning – ${name}`}
    >
      <div className="bg-white w-full max-w-4xl max-h-full flex flex-col overflow-hidden rounded-t-2xl sm:rounded-xl shadow-xl" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <header className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-slate-200">
          <button type="button" onClick={() => goSeries(-1)} aria-label="Forrige serie" className="p-3 sm:p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">
            <ChevronLeft className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h2 className="truncate text-sm font-semibold text-slate-900">{name}</h2>
            <p className="text-[11px] text-slate-500">
              {ROLE_LABELS[current.role]} · serie {pos + 1} av {order.length}
            </p>
          </div>
          <button type="button" onClick={() => goSeries(1)} aria-label="Neste serie" className="p-3 sm:p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">
            <ChevronRight className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
          <button type="button" onClick={onClose} aria-label="Lukk" className="p-3 sm:p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition">
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-auto">
          <div className="grid md:grid-cols-[minmax(0,1fr)_17rem] gap-4 p-3 sm:p-4">
            <div className="space-y-3">
              <div className="flex justify-center">
                <ViewModeSwitch mode={mode} onChange={(m) => dispatch({ type: 'mode', mode: m })} hideOriginal={hideOriginal} />
              </div>
              {level.text && <p className="text-center text-[11px] text-slate-500">{level.text}</p>}

              {mode === 'digital' && (
                <div className="space-y-2">
                <div className="flex justify-center">
                  <ZoomSwitch zoom={state.zoom} onChange={(zoom) => {
                    dispatch({ type: 'zoom', zoom });
                    onZoomChange?.(zoom);
                  }} />
                </div>
                <div className="mx-auto w-full max-w-[26rem] rounded-xl bg-slate-50 p-2">
                  <DigitalTarget
                    view={view}
                    zoom={state.zoom}
                    selectedIndex={state.selected}
                    onSelect={(index) => dispatch({ type: 'select', index: index === state.selected ? null : index })}
                    showNumbers={state.showNumbers}
                    highlightLast={state.highlightLast}
                    label={name}
                    onShowFull={() => {
                      dispatch({ type: 'zoom', zoom: 'full' });
                      onZoomChange?.('full');
                    }}
                  />
                </div>
                </div>
              )}
              {mode === 'original' && (
                <div className="mx-auto w-full max-w-[32rem] space-y-2">
                <div className="rounded-xl overflow-hidden border border-slate-200">
                  <OriginalCrop
                    image={extra ? extra.image : image}
                    crop={extra ? null : crops[seriesId] ?? null}
                    name={name}
                    onEditCrop={onEditCrop ? () => onEditCrop(seriesId) : undefined}
                    missingImageText={missingImageText}
                    className="aspect-[4/3]"
                  />
                </div>
                {extras.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600" role="group" aria-label="Bilder som dokumenterer serien">
                    <span>Viser:</span>
                    {[{ label: 'Seriens bilde', available: !!image }, ...extras.map((x) => ({ label: x.label, available: true }))]
                      .filter((o) => o.available)
                      .map((o) => {
                        const on = (o.label === 'Seriens bilde' ? null : o.label) === (extra ? extra.label : null);
                        return (
                          <button
                            key={o.label}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setShownExtra(o.label === 'Seriens bilde' ? null : o.label)}
                            className={`rounded-full border px-2 py-0.5 font-medium transition ${on ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                          >
                            {o.label}
                          </button>
                        );
                      })}
                  </div>
                )}
                </div>
              )}
              {mode === 'values' && (
                <div className="rounded-xl bg-slate-50 p-3">
                  <ShotValueList
                    view={view}
                    large
                    selectedIndex={state.selected}
                    highlightLast={state.highlightLast}
                    onSelect={(index) => dispatch({ type: 'select', index: index === state.selected ? null : index })}
                  />
                </div>
              )}

              <p className="text-center text-[11px] text-slate-500 leading-snug">
                {mode === 'original'
                  ? 'Originalbildet er dokumentasjonen. Sammenlign verdiene med den digitale visningen.'
                  : 'Estimert plassering etter registrert pilretning, med avstand fra sentrum etter desimalverdien. Valgt skudd viser hele området det kan ligge i – ikke et målt treffpunkt.'}
              </p>
            </div>

            <aside className="space-y-3">
              <SeriesFacts sum={current.sum} innerTens={current.innerTens} shotCount={current.shotCount} decimalSum={current.decimalSum} position={positionLabel(current)} time={current.fixedTimeSeconds} />

              <div className="rounded-xl border border-slate-200 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'step', delta: -1, count: view.shotCount })}
                    disabled={view.shotCount === 0}
                    aria-label="Forrige skudd"
                    className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <p className="text-xs font-medium text-slate-600 tabular-nums">
                    {shot ? `Skudd ${shot.number} av ${view.shotCount}` : `${view.shotCount} skudd`}
                  </p>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'step', delta: 1, count: view.shotCount })}
                    disabled={view.shotCount === 0}
                    aria-label="Neste skudd"
                    className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                {shot ? <ShotDetails shot={shot} /> : <p className="text-xs text-slate-500">Trykk på et skudd, eller bruk pilene, for å se detaljer.</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                <Toggle on={state.showNumbers} onClick={() => dispatch({ type: 'toggle_numbers' })} icon={Hash} label="Skuddnummer" />
                <Toggle on={state.highlightLast} onClick={() => dispatch({ type: 'toggle_last' })} icon={Target} label="Siste skudd" />
              </div>

              {onEditCrop || editable ? (
                <a
                  href={`#${editTargetId(seriesId, shot?.number ?? null)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    const target = editTargetId(seriesId, shot?.number ?? null);
                    onClose();
                    // Re-selecting the same target must still fire hashchange.
                    if (window.location.hash === `#${target}`) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
                    window.location.hash = target;
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  <PencilLine className="w-4 h-4" /> {shot ? `Rediger skudd ${shot.number}` : 'Rediger skudd'}
                </a>
              ) : (
                <p className="text-center text-[11px] text-slate-500">Lagret resultat – kun visning.</p>
              )}
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}

function SeriesFacts({
  sum,
  innerTens,
  shotCount,
  decimalSum,
  position,
  time,
}: {
  sum: number;
  innerTens: number;
  shotCount: number;
  decimalSum: number | null;
  position: string | null;
  time: number | null;
}) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-3xl font-semibold tabular-nums text-slate-900 leading-none">
        {sum}
        <span className="text-lg font-medium text-slate-500">/{innerTens}*</span>
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt className="text-slate-500">Skudd</dt>
        <dd className="text-right tabular-nums text-slate-800">{shotCount}</dd>
        <dt className="text-slate-500">Desimalsum</dt>
        <dd className="text-right tabular-nums text-slate-800">{formatDecimal(decimalSum)}</dd>
        <dt className="text-slate-500">Stilling</dt>
        <dd className="text-right text-slate-800">{position ?? 'Ukjent'}</dd>
        {time !== null && (
          <>
            <dt className="text-slate-500 inline-flex items-center gap-1">
              <Clock className="w-3 h-3" /> Tid
            </dt>
            <dd className="text-right tabular-nums text-slate-800">{formatSeconds(time)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function ShotDetails({ shot }: { shot: TargetShotView }) {
  const direction =
    shot.directionStatus === 'missing'
      ? 'Ikke avlest'
      : `${directionText(shot.direction)}${shot.directionStatus === 'uncertain' ? ' (usikker)' : ''}`;
  const rows: [string, string][] = [
    ['Notasjon', shot.notation || '–'],
    ['Poeng', shot.points === null ? 'Ugyldig verdi' : String(shot.points)],
    ['Desimal', formatDecimal(shot.decimal)],
    ['Innertier', shot.innerTen ? 'Ja' : 'Nei'],
    ['Retning', direction],
    ['Avlesning', !shot.valid ? 'Må rettes' : shot.uncertain ? 'Usikker' : 'Sikker'],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-500">{k}</dt>
          <dd
            className={`text-right font-medium ${
              (k === 'Avlesning' && v !== 'Sikker') || (k === 'Retning' && shot.directionStatus !== 'read') ? 'text-amber-700' : 'text-slate-900'
            } ${k === 'Notasjon' ? 'font-mono' : ''}`}
          >
            {k === 'Innertier' && shot.innerTen && <Star className="inline w-3 h-3 mr-1 text-emerald-600" />}
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Toggle({ on, onClick, icon: Icon, label }: { on: boolean; onClick: () => void; icon: typeof Hash; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
        on ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
    </button>
  );
}
