import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ExternalLink, FileImage, ImageOff, Images, Link2, Loader2 } from 'lucide-react';
import { SIGNED_URL_SECONDS, signedOriginalUrl, type SessionSources } from '../../lib/scorecard/import-service';
import { groupSourceImages, originalNumberLabel, programSeriesName, seriesName, signedUrlNeedsRenewal, type HistoryImage } from '../../lib/scorecard/history-sources';
import type { TrainingSeries, TrainingShotRow } from '../../types/database';

/** A signed link that renews itself before it expires, after an app switch, and when the image fails to load. */
function useRenewingUrl(storagePath: string) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const issuedAt = useRef(0);
  const retries = useRef(0);

  const renew = useCallback(async () => {
    const next = await signedOriginalUrl(storagePath);
    if (!next) return setFailed(true);
    issuedAt.current = Date.now();
    setFailed(false);
    setUrl(next);
  }, [storagePath]);

  useEffect(() => {
    void renew();
    const timer = window.setInterval(() => void renew(), (SIGNED_URL_SECONDS - 30) * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && signedUrlNeedsRenewal(issuedAt.current, Date.now(), SIGNED_URL_SECONDS)) void renew();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [renew]);

  const onError = () => {
    if (retries.current >= 2) return setFailed(true);
    retries.current += 1;
    void renew();
  };
  const onLoad = () => {
    retries.current = 0;
  };
  return { url, failed, onError, onLoad };
}

function SourceImage({ image, total }: { image: HistoryImage; total: number }) {
  const { url, failed, onError, onLoad } = useRenewingUrl(image.storagePath);
  const label = total > 1 ? `Bilde ${image.order}` : 'Originalbilde';
  return (
    <figure className="rounded-lg border border-slate-200 overflow-hidden bg-white">
      {failed ? (
        <div className="aspect-[4/3] flex flex-col items-center justify-center gap-1 bg-slate-50 text-xs text-red-700 px-2 text-center">
          <ImageOff className="w-5 h-5" /> Bildet kunne ikke hentes
        </div>
      ) : url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="group relative block aspect-[4/3] bg-slate-50" aria-label={`Åpne ${label.toLowerCase()} i full størrelse`}>
          <img src={url} alt={label} onError={onError} onLoad={onLoad} className="w-full h-full object-contain" />
          <span className="absolute top-1.5 right-1.5 rounded-md bg-white/90 p-1 text-slate-600 opacity-0 group-hover:opacity-100 transition">
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </a>
      ) : (
        <div className="aspect-[4/3] flex items-center justify-center bg-slate-50">
          <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
        </div>
      )}
      <figcaption className="px-2 py-1.5 border-t border-slate-200">
        <p className="text-xs font-semibold text-slate-800">{label}</p>
        <p className="text-[11px] text-slate-500 truncate" title={image.seriesNames.join(', ')}>
          {image.seriesNames.length > 0 ? image.seriesNames.join(', ') : 'Ingen serier knyttet til bildet'}
        </p>
      </figcaption>
    </figure>
  );
}

/** Every stored original for the session, grouped per import, plus where each series came from. */
export function SessionSourceImages({ sources, series, shots, programNames }: { sources: SessionSources; series: TrainingSeries[]; shots: TrainingShotRow[]; programNames?: Map<string, string> }) {
  const [shown, setShown] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const groups = groupSourceImages(sources.imports, sources.images, series);
  const imageCount = groups.reduce((n, g) => n + g.images.length, 0);
  if (imageCount === 0) return null;

  const imageNumber = new Map(sources.images.map((i) => [i.id, i.image_order]));
  const traced = series
    .filter((s) => s.scorecard_import_id)
    .map((s) => {
      const own = shots.filter((x) => x.training_series_id === s.id);
      return {
        id: s.id,
        name: programSeriesName(s, programNames),
        original: seriesName(s),
        numbers: originalNumberLabel(own),
        image: s.source_image_id ? imageNumber.get(s.source_image_id) ?? null : null,
        partial: s.documentation === 'aggregate_only' || s.documentation === 'partial_shots' || s.shot_count_known === false,
      };
    });
  const showTrace = traced.some((t) => t.numbers || t.image !== null || t.partial);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4" aria-label="Originalbilder">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Images className="w-4 h-4 text-slate-400" />
          {imageCount === 1 ? 'Originalbilde' : `Originalbilder (${imageCount})`}
        </h2>
        {groups.length > 1 && <span className="text-xs text-slate-500">{groups.length} importer</span>}
      </div>

      {shown ? (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.importId}>
              <p className="text-xs font-semibold text-slate-600 mb-2">
                {g.label}
                {g.sourceLabel && <span className="font-normal text-slate-500"> · {g.sourceLabel}</span>}
                {g.images.length > 1 && <span className="font-normal text-slate-500"> · sammenstilt fra {g.images.length} bilder</span>}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {g.images.map((img) => (
                  <SourceImage key={img.id} image={img} total={g.images.length} />
                ))}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-slate-500">Originalbildene endres aldri. Lenkene fornyes automatisk mens siden er åpen.</p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShown(true)}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
        >
          <FileImage className="w-4 h-4" />
          {imageCount === 1 ? 'Vis originalbildet' : `Vis ${imageCount} originalbilder`}
        </button>
      )}

      {showTrace && (
        <div className="mt-4 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setTraceOpen((o) => !o)}
            aria-expanded={traceOpen}
            className="w-full min-h-[44px] flex items-center gap-1.5 text-left text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span className="flex-1">Serier og kilder ({traced.length})</span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${traceOpen ? 'rotate-180' : ''}`} />
          </button>
          {traceOpen && (
          <ul className="divide-y divide-slate-100 text-xs">
            {traced.map((t) => (
              <li key={t.id} className="py-1.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span className="font-medium text-slate-800 min-w-[6rem]">{t.name}</span>
                  {t.image !== null && <span className="text-slate-500">fra bilde {t.image}</span>}
                  {t.partial && <span className="rounded-full bg-amber-50 border border-amber-200 px-1.5 text-[11px] font-medium text-amber-800">Delvis dokumentert</span>}
                </div>
                <p className="text-[11px] text-slate-500">
                  Navn på kilden: {t.original}
                  {t.numbers && <> · skudd {t.numbers} på kilden</>}
                </p>
              </li>
            ))}
          </ul>
          )}
        </div>
      )}
    </section>
  );
}
