import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, Clock, Crop, Plus, Star, Trash2, X } from 'lucide-react';
import type { CropRect, ViewImage } from '../../lib/scorecard/lab-session';
import { parseShotNotation } from '../../lib/scorecard/notation';
import { formatSeconds, parseSeconds, ROLE_LABELS, type ClassifiedSeries, type SeriesOverride, type SeriesRole } from '../../lib/scorecard/program';
import { CropThumb } from './ScorecardCropDialog';
import { LOW_CONFIDENCE_THRESHOLD } from '../../lib/scorecard/validation';
import type { ScorecardSeries, ScorecardShot, SeriesComputation, ShotDirection, ValidationIssue } from '../../lib/scorecard/types';
import { DIRECTION_OPTIONS, inputClass, parseCountInput } from './labels';
import { editTargetId } from '../../lib/target-display';

interface Props {
  series: ScorecardSeries;
  calc: SeriesComputation;
  issues: ValidationIssue[];
  changedShotIds: Set<string>;
  classified: ClassifiedSeries;
  override: SeriesOverride;
  onOverride: (update: (o: SeriesOverride) => SeriesOverride) => void;
  image: ViewImage | null;
  crop: CropRect | null;
  onEditCrop: () => void;
  onSeriesChange: (patch: Partial<Omit<ScorecardSeries, 'id' | 'shots'>>) => void;
  onShotChange: (shotId: string, patch: Partial<Omit<ScorecardShot, 'id'>>) => void;
  onAddShot: () => void;
  onRemoveShot: (shotId: string) => void;
  onRemoveSeries: () => void;
}


export function ScorecardSeriesCard({
  series,
  calc,
  issues,
  changedShotIds,
  classified,
  override,
  onOverride,
  image,
  crop,
  onEditCrop,
  onSeriesChange,
  onShotChange,
  onAddShot,
  onRemoveShot,
  onRemoveSeries,
}: Props) {
  const isSighter = series.kind === 'sighter';
  const [open, setOpen] = useState(() => issues.some((i) => i.severity === 'error') || classified.uncertain);
  // «Rediger skudd» in the large view navigates to #series-… or #shot-…; the card opens itself and focuses the field.
  useEffect(() => {
    const onHash = () => {
      const target = decodeURIComponent(window.location.hash.slice(1));
      if (target !== `series-${series.id}` && !target.startsWith(`shot-${series.id}-`)) return;
      setOpen(true);
      window.setTimeout(() => {
        const el = document.getElementById(target);
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (el instanceof HTMLInputElement) el.focus({ preventScroll: true });
      }, 60);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [series.id]);
  const seriesErrors = issues.filter((i) => i.severity === 'error' && !i.shotId);
  const sumMismatch = issues.some((i) => i.code === 'series_sum_mismatch');
  const innerMismatch = issues.some((i) => i.code === 'series_inner_mismatch');
  const countMismatch = issues.some((i) => i.code === 'series_shot_count');

  const border = seriesErrors.length > 0 ? 'border-red-200' : isSighter ? 'border-slate-200 border-dashed' : 'border-slate-200';

  const flagged = seriesErrors.length > 0 || classified.uncertain || classified.notes.length > 0;

  return (
    <section id={`series-${series.id}`} className={`bg-white rounded-xl border ${border} transition-colors scroll-mt-24`}>
      <div className="flex items-center gap-2 pr-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 text-left rounded-xl hover:bg-slate-50 transition"
      >
        <span className="w-7 h-7 shrink-0 rounded-full bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center tabular-nums">
          {classified.order}
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-slate-900 truncate">{classified.normalizedName}</span>
            <RoleBadge role={classified.role} uncertain={classified.uncertain} />
            {flagged && <AlertTriangle className="w-3.5 h-3.5 text-amber-700" aria-label="Bør kontrolleres" />}
          </span>
          <span className="block text-xs text-slate-500 truncate">
            {classified.originalName !== classified.normalizedName && <>Kilden: {classified.originalName} · </>}
            {classified.position?.notation ?? 'stilling ukjent'}
            {classified.fixedTimeSeconds !== null && <> · {formatSeconds(classified.fixedTimeSeconds)} fast tid</>}
            {classified.maxTimeSeconds !== null && <> · maks {formatSeconds(classified.maxTimeSeconds)}</>}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className="block text-lg font-semibold tabular-nums text-slate-900 leading-tight">
            {calc.computedSum}
            <span className="text-sm text-slate-500">/{calc.innerTensKnown ? calc.computedInnerTens : '?'}</span>
          </span>
          <span className="block text-[11px] text-slate-500 tabular-nums">
            {calc.aggregateOnly ? (series.expectedShotCount !== null ? `${series.expectedShotCount} skudd · bare seriesum` : 'bare seriesum') : `${calc.shotCount} skudd`}
          </span>
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {image && (
        <button
          type="button"
          onClick={onEditCrop}
          title={crop ? 'Juster skiveutsnitt' : 'Velg skiveutsnitt'}
          aria-label={crop ? 'Juster skiveutsnitt' : 'Velg skiveutsnitt'}
          className="shrink-0 rounded-lg hover:ring-2 hover:ring-sky-300 transition"
        >
          {crop ? (
            <CropThumb image={image} rect={crop} className={`h-12 max-w-[4.5rem] ${crop.uncertain ? 'border-amber-300' : ''}`} />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-500 hover:text-sky-800">
              <Crop className="w-4 h-4" />
            </span>
          )}
        </button>
      )}
      </div>

      {open && (
      <div className="border-t border-slate-100">
      <header className="flex flex-wrap items-center gap-2 px-4 pt-4">
        <input
          value={series.label}
          onChange={(e) => onSeriesChange({ label: e.target.value })}
          aria-label="Serienavn"
          className="flex-1 min-w-[8rem] bg-transparent font-semibold text-slate-900 rounded-md px-2 py-1 -ml-2 border border-transparent hover:border-slate-200 focus:border-slate-300 focus:ring-2 focus:ring-emerald-500 transition"
        />
        <select
          value={series.kind}
          onChange={(e) => onSeriesChange({ kind: e.target.value as ScorecardSeries['kind'] })}
          className="text-xs font-medium rounded-lg border border-slate-300 px-2 py-1.5 text-slate-700"
          aria-label="Serietype"
        >
          <option value="counting">Tellende</option>
          <option value="sighter">Prøveskudd</option>
        </select>
        <button
          type="button"
          onClick={onRemoveSeries}
          title="Fjern serie"
          aria-label="Fjern serie"
          className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 transition"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </header>

      <ClassificationFields classified={classified} override={override} onOverride={onOverride} />

      {image && (
        <div className="px-4 pt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <Crop className="w-3.5 h-3.5" />
          {crop ? (crop.source === 'ai' ? (crop.uncertain ? 'Usikkert AI-forslag til skiveutsnitt' : 'Skiveutsnitt foreslått av AI') : 'Skiveutsnitt valgt av deg') : 'Ingen skiveutsnitt'}
          <button type="button" onClick={onEditCrop} className="font-medium text-sky-800 hover:underline">
            {crop ? 'Juster eller erstatt' : 'Velg fra bildet'}
          </button>
        </div>
      )}

      {isSighter ? (
        <p className="px-4 pt-2 text-xs text-slate-500">Telles ikke i resultatet.</p>
      ) : (
        <div className="grid grid-cols-3 gap-3 px-4 pt-3">
          <Stat label="Sum" computed={calc.computedSum} mismatch={sumMismatch}>
            <input
              type="number"
              inputMode="numeric"
              value={series.reportedSum ?? ''}
              onChange={(e) => onSeriesChange({ reportedSum: parseCountInput(e.target.value) })}
              className={`${inputClass} py-1.5 tabular-nums`}
              placeholder="Kilde"
              aria-label="Seriesum i kilden"
            />
          </Stat>
          <Stat label="Innertiere" computed={calc.innerTensKnown ? calc.computedInnerTens : 'ukjent'} mismatch={innerMismatch}>
            <input
              type="number"
              inputMode="numeric"
              value={series.reportedInnerTens ?? ''}
              onChange={(e) => onSeriesChange({ reportedInnerTens: parseCountInput(e.target.value) })}
              className={`${inputClass} py-1.5 tabular-nums`}
              placeholder="Kilde"
              aria-label="Innertiere i kilden"
            />
          </Stat>
          <Stat label="Skudd" computed={calc.aggregateOnly ? '–' : calc.shotCount} mismatch={countMismatch}>
            <input
              type="number"
              inputMode="numeric"
              value={series.expectedShotCount ?? ''}
              onChange={(e) => onSeriesChange({ expectedShotCount: parseCountInput(e.target.value) })}
              className={`${inputClass} py-1.5 tabular-nums`}
              placeholder="Forv."
              aria-label="Forventet antall skudd"
            />
          </Stat>
        </div>
      )}

      {calc.aggregateOnly && (
        <p className="mx-4 mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          {calc.computedSum} poeng – individuelle skudd ikke tilgjengelige. Innertiere: {calc.innerTensKnown ? calc.computedInnerTens : 'ukjent'}.
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 p-4">
        {series.shots.map((shot, i) => (
          <ShotTile
            key={shot.id}
            index={i + 1}
            inputId={editTargetId(series.id, i + 1)}
            shot={shot}
            changed={changedShotIds.has(shot.id)}
            onChange={(patch) => onShotChange(shot.id, patch)}
            onRemove={() => onRemoveShot(shot.id)}
          />
        ))}
        <button
          type="button"
          onClick={onAddShot}
          className="min-h-[104px] flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-200 text-sm text-slate-500 hover:border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50 transition"
        >
          <Plus className="w-4 h-4" />
          Skudd
        </button>
      </div>
      </div>
      )}
    </section>
  );
}

const ROLE_TONE: Record<SeriesRole, string> = {
  sighter: 'border-slate-200 bg-slate-50 text-slate-700',
  program: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  omgang: 'border-sky-300 bg-sky-50 text-sky-800',
  extra: 'border-amber-300 bg-amber-50 text-amber-800',
  unclassified: 'border-red-200 bg-red-50 text-red-800',
};

function RoleBadge({ role, uncertain }: { role: SeriesRole; uncertain: boolean }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${ROLE_TONE[role]}`}>
      {ROLE_LABELS[role]}
      {uncertain && ' ?'}
    </span>
  );
}

function ClassificationFields({
  classified,
  override,
  onOverride,
}: {
  classified: ClassifiedSeries;
  override: SeriesOverride;
  onOverride: (update: (o: SeriesOverride) => SeriesOverride) => void;
}) {
  const set = (patch: Partial<SeriesOverride>) =>
    onOverride((o) => {
      const next = { ...o, ...patch };
      (Object.keys(patch) as (keyof SeriesOverride)[]).forEach((k) => patch[k] === undefined && delete next[k]);
      return next;
    });

  return (
    <div className="mx-4 mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs font-medium text-slate-600">Rolle i programmet</span>
          <select
            value={override.role ?? ''}
            onChange={(e) => set({ role: (e.target.value || undefined) as SeriesRole | undefined })}
            className={`${inputClass} mt-1 bg-white`}
          >
            <option value="">Automatisk{override.role ? '' : ` (${ROLE_LABELS[classified.role]})`}</option>
            {(Object.keys(ROLE_LABELS) as SeriesRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        {classified.role === 'extra' && (
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Navn på tilleggskonkurransen</span>
            <input
              value={override.extraName ?? ''}
              onChange={(e) => set({ extraName: e.target.value })}
              placeholder="F.eks. Ola Five"
              className={`${inputClass} mt-1 bg-white`}
            />
          </label>
        )}
        <label className="block">
          <span className="text-xs font-medium text-slate-600">
            Stilling{' '}
            <span className="font-normal text-slate-500">
              ({classified.positionSource === 'user' ? 'ditt valg' : classified.positionSource === 'card' ? 'fra kilden' : 'ikke lest'})
            </span>
          </span>
          <input
            value={override.positionNotation ?? ''}
            onChange={(e) => set({ positionNotation: e.target.value === '' ? undefined : e.target.value })}
            placeholder={classified.positionSource === 'card' ? classified.position?.notation : 'Liggende, Kne, 6K+4L …'}
            className={`${inputClass} mt-1 bg-white`}
          />
        </label>
        <TimeField
          label="Fastsatt skytid"
          hint={classified.timeSource === 'program' ? 'fra programmet' : classified.timeSource === 'manual' ? 'ditt valg' : 'ikke satt'}
          seconds={override.fixedTimeSeconds !== undefined ? override.fixedTimeSeconds : null}
          placeholder={classified.timeSource === 'program' ? formatSeconds(classified.fixedTimeSeconds) : 'm:ss'}
          onChange={(s) => set({ fixedTimeSeconds: s ?? undefined })}
        />
        <TimeField
          label="Faktisk brukt tid"
          hint="bare hvis du vet den"
          seconds={override.actualTimeSeconds ?? null}
          placeholder="m:ss"
          onChange={(s) => set({ actualTimeSeconds: s ?? undefined })}
        />
      </div>
      {classified.notes.length > 0 && (
        <ul className="text-xs text-amber-800 space-y-0.5">
          {classified.notes.map((n, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TimeField({
  label,
  hint,
  seconds,
  placeholder,
  onChange,
}: {
  label: string;
  hint: string;
  seconds: number | null;
  placeholder?: string;
  onChange: (seconds: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? formatSeconds(seconds);
  const invalid = draft !== null && draft.trim() !== '' && parseSeconds(draft) === null;
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600 flex items-center gap-1">
        <Clock className="w-3 h-3" />
        {label} <span className="font-normal text-slate-500">({hint})</span>
      </span>
      <input
        value={text}
        inputMode="numeric"
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft === null) return;
          const parsed = parseSeconds(draft);
          if (draft.trim() === '' || parsed !== null) {
            onChange(parsed);
            setDraft(null);
          }
        }}
        className={`${inputClass} mt-1 bg-white tabular-nums ${invalid ? 'border-red-300' : ''}`}
      />
      {invalid && <span className="text-[11px] text-red-700">Skriv som 1:15 eller 75</span>}
    </label>
  );
}

function Stat({ label, computed, mismatch, children }: { label: string; computed: number | string; mismatch: boolean; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-1 mb-1">
        <span className="text-xs text-slate-500">{label}</span>
        <span className={`text-lg font-semibold tabular-nums leading-tight ${mismatch ? 'text-red-700' : 'text-slate-900'}`}>{computed}</span>
      </div>
      {children}
    </div>
  );
}

function ShotTile({
  index,
  inputId,
  shot,
  changed,
  onChange,
  onRemove,
}: {
  index: number;
  inputId: string;
  shot: ScorecardShot;
  changed: boolean;
  onChange: (patch: Partial<Omit<ScorecardShot, 'id'>>) => void;
  onRemove: () => void;
}) {
  const parsed = parseShotNotation(shot.notation);
  const lowConfidence = shot.confidence !== null && shot.confidence < LOW_CONFIDENCE_THRESHOLD;
  const flagged = shot.uncertain || lowConfidence;

  const tone = !parsed.ok
    ? 'border-red-300 bg-red-50'
    : flagged
      ? 'border-amber-300 bg-amber-50'
      : parsed.isInnerTen
        ? 'border-emerald-300 bg-emerald-50'
        : 'border-slate-200 bg-slate-50';

  return (
    <div className={`group relative rounded-lg border p-2 transition-colors ${tone}`}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
          #{index}
          {changed && <span className="ml-1.5 text-blue-700">endret</span>}
        </span>
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => onChange({ uncertain: !shot.uncertain })}
            title={shot.uncertain ? 'Fjern usikker-markering' : 'Marker som usikker'}
            aria-pressed={shot.uncertain}
            className={`p-1 rounded transition ${shot.uncertain ? 'text-amber-700' : 'text-slate-400 hover:text-amber-700'}`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            title="Fjern skudd"
            aria-label={`Fjern skudd ${index}`}
            className="p-1 rounded text-slate-400 hover:text-red-700 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <input
        value={shot.notation}
        onChange={(e) => onChange({ notation: e.target.value })}
        placeholder="*.7"
        id={inputId}
        aria-label={`Skudd ${index} notasjon`}
        spellCheck={false}
        autoCapitalize="characters"
        className="w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
      />

      <div className="flex items-center justify-between gap-1 mt-1.5 min-h-[20px]">
        <span className="flex items-center gap-1 text-xs tabular-nums">
          {parsed.ok ? (
            <>
              {parsed.isInnerTen && <Star className="w-3 h-3 text-emerald-700 fill-current" aria-label="Innertier" />}
              <span className="font-semibold text-slate-900">{parsed.points}</span>
              {parsed.decimal !== null && <span className="text-slate-500">({parsed.decimal.toFixed(1).replace('.', ',')})</span>}
            </>
          ) : (
            <span className="text-red-700 font-medium">{parsed.reason === 'empty' ? 'Mangler' : 'Ugyldig'}</span>
          )}
        </span>
        {lowConfidence && <span className="text-[11px] text-amber-700 tabular-nums">{Math.round((shot.confidence ?? 0) * 100)} %</span>}
      </div>

      <select
        value={shot.direction ?? ''}
        onChange={(e) => onChange({ direction: (e.target.value || null) as ShotDirection | null })}
        aria-label={`Skudd ${index} retning`}
        className="mt-1.5 w-full rounded-md border border-slate-300 px-1.5 py-1 text-xs text-slate-700"
      >
        <option value="">Retning</option>
        {DIRECTION_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}
