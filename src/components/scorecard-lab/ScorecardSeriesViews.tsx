import { AlertTriangle, Crop, Focus, Image as ImageIcon, ImageOff, ListOrdered, Maximize, Pencil, Search, Sparkles, Target, ZoomIn } from 'lucide-react';
import type { CropRect, ViewImage } from '../../lib/scorecard/lab-session';
import { VIEW_MODE_LABELS, type TargetSeriesView, type TargetShotView, type TargetViewMode, type ZoomMode } from '../../lib/target-display';
import type { ShotDirection } from '../../lib/scorecard/types';
import { CropThumb } from './ScorecardCropDialog';
import { DIRECTION_OPTIONS } from './labels';

const MODE_ICONS: Record<TargetViewMode, typeof Target> = { digital: Target, original: ImageIcon, values: ListOrdered };
const MODES: TargetViewMode[] = ['digital', 'original', 'values'];

export function ViewModeSwitch({
  mode,
  onChange,
  compact = false,
  hideOriginal = false,
}: {
  mode: TargetViewMode;
  onChange: (mode: TargetViewMode) => void;
  compact?: boolean;
  /** No image documents the series: the image option is left out instead of leading to an empty view. */
  hideOriginal?: boolean;
}) {
  return (
    <div role="tablist" aria-label="Visning" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
      {MODES.filter((m) => !(hideOriginal && m === 'original')).map((m) => {
        const Icon = MODE_ICONS[m];
        const active = m === mode;
        return (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={active}
            title={VIEW_MODE_LABELS[m]}
            aria-label={VIEW_MODE_LABELS[m]}
            onClick={() => onChange(m)}
            className={`flex items-center gap-1.5 rounded-md font-medium transition ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            <Icon className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            {!compact && <span>{VIEW_MODE_LABELS[m]}</span>}
          </button>
        );
      })}
    </div>
  );
}

const ZOOM_OPTIONS: { value: ZoomMode; label: string; short: string; icon: typeof Target }[] = [
  { value: 'full', label: 'Hel skive 1×', short: 'Hel', icon: Maximize },
  { value: 'normal', label: 'Normal 2,27×', short: 'Normal', icon: Search },
  { value: 'detail', label: 'Detalj 4,5×', short: 'Detalj', icon: Focus },
  { value: 'auto', label: 'Automatisk zoom', short: 'Auto', icon: ZoomIn },
];

export function ZoomSwitch({ zoom, onChange }: { zoom: ZoomMode; onChange: (zoom: ZoomMode) => void }) {
  return (
    <div role="radiogroup" aria-label="Zoom" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
      {ZOOM_OPTIONS.map(({ value, label, short, icon: Icon }) => {
        const active = value === zoom;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => onChange(value)}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
              active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="lg:hidden">{short}</span>
            <span className="hidden lg:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function directionText(direction: ShotDirection | null): string {
  return DIRECTION_OPTIONS.find((o) => o.value === direction)?.label ?? 'Ikke avlest';
}

function directionGlyph(shot: TargetShotView): string {
  return shot.direction ? directionText(shot.direction).split(' ')[0] : '';
}

function chipTone(shot: TargetShotView, selected: boolean): string {
  if (selected) return 'border-sky-700 bg-sky-700 text-white';
  if (!shot.valid) return 'border-red-200 bg-red-50 text-red-800';
  if (shot.uncertain) return 'border-amber-300 bg-amber-50 text-amber-800';
  if (shot.innerTen) return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  return 'border-slate-200 bg-slate-50 text-slate-700';
}

/** Shot values in firing order; inner tens, uncertain readings and the last shot are marked. */
export function ShotValueList({
  view,
  selectedIndex = null,
  onSelect,
  highlightLast = true,
  large = false,
}: {
  view: TargetSeriesView;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  highlightLast?: boolean;
  large?: boolean;
}) {
  if (view.shots.length === 0) return <p className="text-xs text-slate-500">Ingen skudd registrert.</p>;
  return (
    <ol className={`flex flex-wrap ${large ? 'gap-1.5' : 'gap-1'}`}>
      {view.shots.map((shot) => {
        const selected = shot.index === selectedIndex;
        const last = highlightLast && shot.isLast;
        const body = (
          <>
            <span className={`tabular-nums ${selected ? 'text-sky-100' : 'text-slate-500'} ${large ? 'text-[10px]' : 'text-[9px]'}`}>{shot.number}</span>
            <span className="font-mono">{shot.notation || '–'}</span>
            {large && shot.direction && (
              <span className={`text-[11px] ${shot.directionStatus === 'uncertain' ? 'opacity-50' : ''}`} aria-hidden="true">
                {directionGlyph(shot)}
              </span>
            )}
          </>
        );
        const cls = `inline-flex items-baseline gap-1 rounded border ${large ? 'px-2 py-1 text-sm' : 'px-1.5 py-0.5 text-[11px]'} ${chipTone(shot, selected)} ${
          last && !selected ? 'ring-1 ring-amber-500' : ''
        }`;
        return (
          <li key={shot.index}>
            {onSelect ? (
              <button type="button" onClick={() => onSelect(shot.index)} aria-pressed={selected} className={`${cls} transition hover:shadow-sm`}>
                {body}
              </button>
            ) : (
              <span className={cls}>{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const TILE_RATIO = 4 / 3;

/**
 * The series' area of the original image, or a prompt to choose one. Always just a view of the photo.
 * Without onEditCrop the view is read-only: a missing crop is reported, never drawn or guessed.
 */
export function OriginalCrop({
  image,
  crop,
  name,
  onEditCrop,
  missingImageText = 'Ingen bilde knyttet til avlesningen',
  className = 'aspect-[4/3]',
}: {
  image: ViewImage | null;
  crop: CropRect | null;
  name: string;
  onEditCrop?: () => void;
  missingImageText?: string;
  className?: string;
}) {
  if (!image) {
    return (
      <div className={`${className} flex flex-col items-center justify-center gap-1 bg-slate-50 text-slate-500 text-center px-2`}>
        <ImageOff className="w-5 h-5" />
        <span className="text-[11px]">{missingImageText}</span>
      </div>
    );
  }

  if (!crop) {
    if (!onEditCrop) {
      // No located crop: the whole original is shown and opened as it is, never cut to a guessed area.
      return (
        <a
          href={image.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Åpne hele originalbildet for ${name}`}
          className={`${className} relative w-full flex items-center justify-center bg-slate-100 overflow-hidden group`}
        >
          <img src={image.url} alt={`Hele originalbildet for ${name}`} className="max-h-full max-w-full object-contain" />
          <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-white text-center group-hover:bg-slate-900/90 transition">
            Utsnitt mangler · trykk for hele originalbildet
          </span>
        </a>
      );
    }
    return (
      <button
        type="button"
        onClick={onEditCrop}
        className={`${className} w-full flex flex-col items-center justify-center gap-1 bg-slate-50 text-slate-600 border border-dashed border-slate-200 hover:bg-sky-50 hover:text-sky-800 transition`}
        aria-label={`Velg skiveutsnitt for ${name}`}
      >
        <Crop className="w-5 h-5" />
        <span className="text-[11px] font-medium">Mangler utsnitt</span>
        <span className="text-[10px]">Trykk for å velge</span>
      </button>
    );
  }

  const ratio = (crop.w * image.info.width) / Math.max(1, crop.h * image.info.height);
  const fit = ratio >= TILE_RATIO ? 'w-full' : 'h-full';
  const badge =
    crop.source === 'ai'
      ? crop.uncertain
        ? { text: 'Usikkert AI-forslag', tone: 'bg-amber-50 text-amber-800 border-amber-300', icon: AlertTriangle }
        : { text: 'AI-forslag', tone: 'bg-sky-50 text-sky-800 border-sky-300', icon: Sparkles }
      : null;
  const content = (
    <>
      <CropThumb image={image} rect={crop} className={`${fit} rounded-none border-0`} />
      {badge && (
        <span className={`absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${badge.tone}`}>
          <badge.icon className="w-3 h-3" />
          {badge.text}
        </span>
      )}
    </>
  );
  const frame = `${className} relative w-full flex items-center justify-center bg-slate-100 overflow-hidden`;

  if (!onEditCrop) return <div className={frame}>{content}</div>;
  return (
    <button type="button" onClick={onEditCrop} title="Juster utsnitt" className={`${frame} group`}>
      {content}
      <span className="absolute right-1.5 bottom-1.5 rounded-full bg-white/90 p-1.5 text-slate-700 shadow-sm opacity-80 group-hover:opacity-100 transition">
        <Pencil className="w-3 h-3" />
      </span>
    </button>
  );
}
