import { useCallback, useEffect, useMemo, useState } from 'react';
import DigitalTarget from '../DigitalTarget';
import { ScorecardSeriesGrid } from '../scorecard-lab/ScorecardSeriesGrid';
import { ScorecardSeriesViewer } from '../scorecard-lab/ScorecardSeriesViewer';
import type { HistoryView } from '../../lib/scorecard/history-view';
import { cropsOnShownImages, resolveSeriesImages } from '../../lib/scorecard/history-sources';
import { ROLE_LABELS } from '../../lib/scorecard/program';
import { buildTargetView, type ZoomMode } from '../../lib/target-display';
import type { TrainingSeries, TrainingShotRow } from '../../types/database';
import type { OriginalImageState } from './useSessionImport';

const VIEWER_STATE = 'seriesViewer';

/** Saved targets, read-only. The phone's back button closes the large view before leaving the page. */
export function SessionImportTargets({ view, original, sourceImages = {}, series, shots, fromCollection = false }: { view: HistoryView; original: OriginalImageState; sourceImages?: Record<string, OriginalImageState>; series: TrainingSeries[]; shots: TrainingShotRow[]; fromCollection?: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<ZoomMode>('auto');

  const open = (id: string) => {
    window.history.pushState({ ...(window.history.state ?? {}), [VIEWER_STATE]: true }, '');
    setOpenId(id);
    setLastId(id);
  };
  const close = useCallback(() => {
    if (window.history.state?.[VIEWER_STATE]) window.history.back();
    else setOpenId(null);
  }, []);

  useEffect(() => {
    if (!openId) return;
    const onPop = () => setOpenId(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [openId]);

  useEffect(() => {
    if (openId || !lastId) return;
    document.getElementById(`series-tile-${lastId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [openId, lastId]);

  if (!view.targets) return <StoredShotTargets series={series} shots={shots} />;
  const { result, classified, crops: allCrops } = view.targets;
  const image = original.state === 'ready' ? original.image : null;
  const states = Object.values(sourceImages);
  const imageOrder = Object.keys(sourceImages);
  // A collection import has one stored image per series; the shared single original is used otherwise.
  const imagesOf = (seriesId: string) => resolveSeriesImages(result.series.find((x) => x.id === seriesId), sourceImages, imageOrder);
  const imageFor = fromCollection ? (seriesId: string) => imagesOf(seriesId).image : undefined;
  const extraImagesFor = fromCollection ? (seriesId: string) => imagesOf(seriesId).extras : undefined;
  // A crop is drawn only on the image it was made on; when another image is shown instead, the whole image is shown.
  const crops = fromCollection ? cropsOnShownImages(result.series, allCrops, (id) => imagesOf(id).imageId) : allCrops;
  const documented = fromCollection ? (seriesId: string) => imagesOf(seriesId).documented : () => original.state !== 'none';
  const stateText = (st: OriginalImageState['state'] | null) =>
    st === 'loading' ? 'Henter originalbildet …' : st === 'failed' ? 'Originalbildet kunne ikke hentes – prøv igjen senere' : 'Originalbildet ble ikke lagret';
  const missingImageText = fromCollection
    ? stateText(states.some((s) => s.state === 'loading') ? 'loading' : states.some((s) => s.state === 'failed') ? 'failed' : null)
    : stateText(original.state === 'ready' ? null : original.state);

  return (
    <div className="mb-4">
      <ScorecardSeriesGrid
        series={result.series}
        classified={classified}
        image={image}
        imageFor={imageFor}
        crops={crops}
        onOpen={open}
        zoom={zoom}
        onZoomChange={setZoom}
        title="Skiver"
        missingImageText={missingImageText}
        documented={documented}
        programConfirmed={view.programConfirmed}
      />
      {openId && (
        <ScorecardSeriesViewer
          series={result.series}
          classified={classified}
          image={image}
          imageFor={imageFor}
          extraImagesFor={extraImagesFor}
          documented={documented}
          crops={crops}
          initialSeriesId={openId}
          suspended={false}
          missingImageText={missingImageText}
          onSeriesChange={setLastId}
          initialZoom={zoom}
          onZoomChange={setZoom}
          onClose={close}
        />
      )}
    </div>
  );
}

/** For imports without a readable confirmed result: simple targets from the stored shots. */
function StoredShotTargets({ series, shots }: { series: TrainingSeries[]; shots: TrainingShotRow[] }) {
  if (series.length === 0) return null;
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4" aria-label="Skiver">
      <h2 className="text-sm font-semibold text-slate-900">Skiver</h2>
      <p className="text-xs text-slate-500 mt-0.5 mb-3">Estimert treffplassering etter registrert pilretning og poengverdi, ikke målte treffpunkter.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {series.map((s) => {
          const own = shots.filter((x) => x.training_series_id === s.id);
          const name = s.original_label || s.program_series_ref || `Serie ${s.order_index + 1}`;
          return (
            <figure key={s.id} className="rounded-lg border border-slate-200 overflow-hidden">
              <figcaption className="px-2 py-1.5 bg-slate-50 border-b border-slate-200">
                <p className="text-xs font-semibold text-slate-800 truncate">{name}</p>
                <p className="text-[11px] text-slate-500">
                  {s.series_role ? ROLE_LABELS[s.series_role] : 'Serie'} · {s.score ?? 0}/{s.inner_hits ?? 0}*
                </p>
              </figcaption>
              {own.length > 0 ? (
                <StoredTarget shots={own} name={name} />
              ) : (
                <p className="aspect-square flex items-center justify-center text-[11px] text-slate-400 px-2 text-center">Kun seriesum</p>
              )}
            </figure>
          );
        })}
      </div>
    </section>
  );
}

function StoredTarget({ shots, name }: { shots: TrainingShotRow[]; name: string }) {
  const view = useMemo(
    () =>
      buildTargetView(
        shots.map((s) => ({ notation: s.original_notation, direction: s.direction, directionUncertain: s.direction_uncertain, uncertain: false, confidence: null })),
      ),
    [shots],
  );
  return (
    <div className="aspect-square flex items-center justify-center bg-white p-1.5">
      <DigitalTarget view={view} compact showNumbers={shots.length <= 10} label={name} className="h-full w-auto" />
    </div>
  );
}
