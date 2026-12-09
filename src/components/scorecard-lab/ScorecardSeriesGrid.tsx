import { useMemo, useState } from 'react';
import { AlertTriangle, Clock, HelpCircle, Maximize2 } from 'lucide-react';
import DigitalTarget from '../DigitalTarget';
import type { CropRect, ViewImage } from '../../lib/scorecard/lab-session';
import { displayName, formatSeconds, overviewSections, positionLabel, type ClassifiedScorecard, type ClassifiedSeries } from '../../lib/scorecard/program';
import type { ScorecardSeries } from '../../lib/scorecard/types';
import { buildTargetView, documentationLevel, formatDecimal, preferredViewMode, type TargetViewMode, type ZoomMode } from '../../lib/target-display';
import { OriginalCrop, ShotValueList, ViewModeSwitch, ZoomSwitch } from './ScorecardSeriesViews';

interface Props {
  series: ScorecardSeries[];
  classified: ClassifiedScorecard;
  image: ViewImage | null;
  /** Per-series source image (multi-image import); overrides `image` when given. */
  imageFor?: (seriesId: string) => ViewImage | null;
  crops: Record<string, CropRect>;
  /** Omitted for saved results: crops and series can then not be edited from the overview. */
  onEditCrop?: (seriesId: string) => void;
  onOpen: (seriesId: string) => void;
  title?: string;
  missingImageText?: string;
  /** Lets the caller hand the chosen zoom mode on to the large view. */
  zoom?: ZoomMode;
  onZoomChange?: (zoom: ZoomMode) => void;
  /** Set once the user confirmed the program; placement the reader only inferred is then settled. */
  programConfirmed?: boolean;
  /** True when the series has a stored source image, even while it loads or after a failed load; keeps the image option visible. */
  documented?: (seriesId: string) => boolean;
}

/** Compact visual overview; editing stays in the detailed series cards below. */
export function ScorecardSeriesGrid({ series, classified, image, imageFor, crops, onEditCrop, onOpen, title = 'Resultatoversikt', missingImageText, zoom: controlledZoom, onZoomChange, programConfirmed = false, documented }: Props) {
  const byId = new Map(series.map((s) => [s.id, s]));
  const imageOf = (seriesId: string) => (imageFor ? imageFor(seriesId) : image);
  const withImage = classified.series.filter((c) => imageOf(c.seriesId));
  const missing = withImage.filter((c) => !crops[c.seriesId]).length;
  const readOnly = !onEditCrop;
  const [ownZoom, setOwnZoom] = useState<ZoomMode>('auto');
  const zoom = controlledZoom ?? ownZoom;
  const setZoom = onZoomChange ?? setOwnZoom;

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4" aria-labelledby="series-grid-title">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="series-grid-title" className="text-sm font-semibold text-slate-900">{title}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <ZoomSwitch zoom={zoom} onChange={setZoom} />
        <p className="text-xs text-slate-500">
          {withImage.length > 0
            ? missing === 0
              ? 'Alle serier har skiveutsnitt'
              : `${missing} ${missing === 1 ? 'serie' : 'serier'} uten originalutsnitt${readOnly ? ' – hele originalbildet kan åpnes' : ''}`
            : readOnly
              ? 'Trykk på en skive for stor visning'
              : 'Digital skive vises uten bilde'}
        </p>
        </div>
      </header>

      {overviewSections(classified).map((section) => (
        <div key={section.key}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{section.title}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-3">
            {section.items.map((c) => (
              <SeriesTile
                key={c.seriesId}
                classified={c}
                series={byId.get(c.seriesId)!}
                image={imageOf(c.seriesId)}
                crop={crops[c.seriesId] ?? null}
                zoom={zoom}
                displayTitle={displayName(c, classified)}
                missingImageText={missingImageText}
                programConfirmed={programConfirmed}
                documented={documented?.(c.seriesId) ?? false}
                onEditCrop={onEditCrop ? () => onEditCrop(c.seriesId) : undefined}
                onOpen={() => onOpen(c.seriesId)}
              />
            ))}
          </div>
        </div>
      ))}

      <p className="text-[11px] text-slate-500 leading-snug">
        Den digitale skiva er et estimat: hvert skudd står i poengringen det fikk, i retningen kilden oppgir, og avstanden fra sentrum følger desimalverdien. Skudd med samme verdi og retning står på samme sted og merkes med antall. Skudd uten retning vises under skiva. Plasseringen er ikke et målt treffpunkt, og skiva er en forenklet tegning med like brede ringer – ikke en målriktig gjengivelse av en bestemt DFS-skive. Automatisk zoom tilpasser utsnittet til seriens ytterste poengring, og går rett til 4,5× når alle treff ligger i 9-ringen eller bedre. Detaljzoom forstørrer midten av skiva omtrent 4,5 ganger; skudd utenfor vises i kanten. Zoom er bare en forstørrelse og påvirker ikke resultatet.
      </p>
    </section>
  );
}

function SeriesTile({
  classified,
  series,
  image,
  crop,
  zoom,
  displayTitle,
  missingImageText,
  programConfirmed,
  documented,
  onEditCrop,
  onOpen,
}: {
  classified: ClassifiedSeries;
  series: ScorecardSeries;
  image: ViewImage | null;
  crop: CropRect | null;
  zoom: ZoomMode;
  displayTitle: string;
  missingImageText?: string;
  programConfirmed: boolean;
  documented: boolean;
  onEditCrop?: () => void;
  onOpen: () => void;
}) {
  const view = useMemo(() => buildTargetView(series.shots), [series.shots]);
  const hideOriginal = !image && !onEditCrop && !documented;
  // The user's own choice wins; until then poorly placed series open on the located crop.
  const [chosen, setMode] = useState<TargetViewMode | null>(null);
  const preferred = chosen ?? preferredViewMode(view, !!crop && !!image);
  const mode = hideOriginal && preferred === 'original' ? 'digital' : preferred;
  const level = documentationLevel(view);
  const name = displayTitle;
  const invalid = !classified.valid;
  // A confirmed program settles only placement inferred from order and shot count; real identity conflicts stay marked.
  const placementUncertain = classified.valid && classified.uncertain && !(programConfirmed && classified.placementInferred);

  return (
    <article id={`series-tile-${series.id}`} className={`scroll-mt-20 flex flex-col rounded-lg border bg-white overflow-hidden transition-shadow hover:shadow-md ${invalid ? 'border-red-300' : placementUncertain ? 'border-amber-300' : 'border-slate-200'}`}>
      <div className="border-b border-slate-100">
        {mode !== 'original' && classified.aggregateOnly && (
          <div className="aspect-[4/3] flex flex-col items-center justify-center gap-1 bg-slate-50 px-3 text-center">
            <span className="text-2xl font-semibold tabular-nums text-slate-900">{classified.sum} poeng</span>
            <span className="text-[11px] text-slate-600">Individuelle skudd ikke tilgjengelige</span>
          </div>
        )}
        {mode === 'digital' && !classified.aggregateOnly && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`Åpne ${name} i stor visning`}
            className="group relative aspect-[4/3] w-full flex items-center justify-center bg-slate-50 hover:bg-slate-100 transition"
          >
            <DigitalTarget view={view} compact zoom={zoom} label={name} className="h-full w-auto p-1.5" />
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-white/90 p-1.5 text-slate-700 shadow-sm opacity-70 group-hover:opacity-100 transition">
              <Maximize2 className="w-3 h-3" />
            </span>
          </button>
        )}
        {mode === 'original' && <OriginalCrop image={image} crop={crop} name={name} onEditCrop={onEditCrop} missingImageText={missingImageText} />}
        {mode === 'values' && !classified.aggregateOnly && (
          <div className="aspect-[4/3] overflow-auto p-2 bg-slate-50">
            <ShotValueList view={view} />
          </div>
        )}
      </div>

      <div className="flex-1 p-2.5 sm:p-3 space-y-1.5">
        <div className="flex items-start justify-between gap-1">
          {onEditCrop ? (
            <a href={`#series-${series.id}`} className="min-w-0 font-semibold text-sm text-slate-900 leading-tight hover:text-sky-800 transition">
              {name}
            </a>
          ) : (
            <button type="button" onClick={onOpen} className="min-w-0 text-left font-semibold text-sm text-slate-900 leading-tight hover:text-sky-800 transition">
              {name}
            </button>
          )}
          {invalid && <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-700" aria-label="Feil i serien" />}
        </div>
        {placementUncertain && (
          <p className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
            <HelpCircle className="w-3 h-3" /> Plassering bør bekreftes
          </p>
        )}

        <p className="text-[11px] text-slate-500 leading-snug">
          {positionLabel(classified) ?? 'Stilling ukjent'}
          {classified.fixedTimeSeconds !== null && (
            <span className="inline-flex items-center gap-0.5 ml-1.5">
              <Clock className="w-3 h-3" />
              {formatSeconds(classified.fixedTimeSeconds)}
            </span>
          )}
        </p>

        <div className="flex items-end justify-between gap-1">
          <span className="text-xl font-semibold tabular-nums text-slate-900 leading-none">
            {classified.sum}
            <span className="text-sm font-medium text-slate-500">/{classified.innerTensKnown ? classified.innerTens : '?'}*</span>
          </span>
          <span className="text-right text-[11px] text-slate-500 tabular-nums leading-tight">
            {classified.aggregateOnly ? 'bare seriesum' : `${classified.shotCount} skudd`}
            {classified.decimalSum !== null && <span className="block">{formatDecimal(classified.decimalSum)}</span>}
          </span>
        </div>

        {!classified.aggregateOnly && level.text && <p className="text-[10px] text-slate-500 leading-snug">{level.text}</p>}

        <div className="pt-0.5">
          <ViewModeSwitch mode={mode} onChange={setMode} compact hideOriginal={hideOriginal} />
        </div>
      </div>
    </article>
  );
}
