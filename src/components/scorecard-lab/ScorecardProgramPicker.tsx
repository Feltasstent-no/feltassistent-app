import { useState } from 'react';
import { Check, CheckCircle2, ChevronDown, Lightbulb, PenLine, Plus, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { ShooterClassSetup } from '../../lib/dfs-class-config';
import {
  baneProgramFor,
  classDisplayName,
  CUSTOM_PROGRAM_ID,
  DISTANCES,
  extrasFor,
  findCatalogProgram,
  LEVEL_LABELS,
  programsFor,
  quickPicksFor,
  SCOPE_LABELS,
  VERIFICATION_LABELS,
  type CustomProgramSpec,
  type ExtraAdjustment,
  type ProgramScope,
  type Verification,
} from '../../lib/scorecard/program-catalog';
import {
  applySetupSuggestion,
  formatSeconds,
  suggestionLabel,
  suggestSetups,
  type ClassificationInput,
  type ClassifiedScorecard,
  type CustomExtra,
  type SetupSuggestion,
} from '../../lib/scorecard/program';
import {
  chosenSuggestion,
  choiceIsComplete,
  choiceMatches,
  choiceSummaryParts,
  CLASS_ORIGIN_LABELS,
  distanceDeviation,
  distanceOrigin,
  effectiveScope,
  pickerSuggestions,
  sourceNoun,
  suggestionKey,
  suggestionNotes,
  type ClassPreset,
} from '../../lib/scorecard/program-choice';
import type { ScorecardResult } from '../../lib/scorecard/types';
import { inputClass } from './labels';

interface Props {
  result: ScorecardResult;
  classified: ClassifiedScorecard;
  classification: ClassificationInput;
  dfsClasses: ShooterClassSetup[] | null;
  onChange: (update: (c: ClassificationInput) => ClassificationInput) => void;
  /** Set only by the user pressing «Bekreft program»; a preselection is never a confirmation. */
  confirmed: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
  /** Where a preselected class came from; shown only while that class is still the one chosen. */
  classPreset?: ClassPreset | null;
}

const DEFAULT_CUSTOM: CustomProgramSpec = { name: '', programShots: 25, milestones: [15], omgangShots: null, omgangTimeSeconds: null };
const SCOPES: ProgramScope[] = ['initial', 'main', 'complete'];
const SCOPE_CUSTOM = 'custom-scope';

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Read-only line once a program is confirmed: what is chosen and a way back into the picker. */
function ConfirmedChoice({ parts, onEdit }: { parts: string[]; onEdit: () => void }) {
  return (
    <div className="p-4 border-b border-slate-100">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
        <p className="min-w-0 flex-1 text-sm text-emerald-950">
          <span className="font-semibold">Valgt program</span>
          {parts.map((p) => (
            <span key={p}> · {p}</span>
          ))}
        </p>
        <button
          type="button"
          onClick={onEdit}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
        >
          <PenLine className="w-3.5 h-3.5" />
          Endre program
        </button>
      </div>
    </div>
  );
}

/** Official program for a distance, keeping the 15 m alternative when one is chosen. */
function programForDistance(currentId: string, d: number): string {
  const current = findCatalogProgram(currentId);
  if (current?.distances.includes(d)) return current.id;
  return (d === 15 ? programsFor({ distanceM: 15, classKey: null })[0] : baneProgramFor(d))?.id ?? 'free';
}

export function ScorecardProgramPicker({ result, classified, classification, dfsClasses, onChange, confirmed, onConfirmedChange, classPreset = null }: Props) {
  const { program, variant } = classified;
  const mode = program.level === 'training' ? 'free' : program.level === 'custom' ? 'custom' : 'table';
  const distance = classification.distanceM ?? result.metadata.distanceMeters ?? program.distances[0] ?? 15;
  const classKey = classification.classKey ?? null;
  const extras = classification.extras ?? program.defaultExtras;
  const customExtras = classification.customExtras ?? [];

  const tableProgram = mode === 'table' && program.requiresClass ? program : null;
  const inTable = new Set(tableProgram?.classes ?? []);
  const classes = dfsClasses ?? [];
  const listedClasses = classes.filter((c) => inTable.has(c.class_key));
  const otherClasses = classes.filter((c) => !inTable.has(c.class_key));
  const alternatives = programsFor({ distanceM: distance, classKey: null });
  const quickPicks = quickPicksFor(classKey, distance === 15 ? null : distance);
  const complete = choiceIsComplete(classified);
  const preset = classPreset && classPreset.classKey === classKey ? classPreset : null;
  const rankingClass = classPreset?.origin === 'profile' ? classPreset.classKey : null;
  const suggestions = pickerSuggestions(suggestSetups(result, classes, rankingClass), confirmed && complete);
  const noun = sourceNoun(result);
  const notes = suggestionNotes(suggestions, classification, noun);
  const chosen = chosenSuggestion(suggestions, classification, classified);
  const others = chosen ? suggestions.filter((s) => s !== chosen) : suggestions;
  const distanceInfo = distanceOrigin(result, classification);
  const deviation = distanceDeviation(result, classification);

  const setDiscipline = (v: string) =>
    onChange((c) => {
      if (v === 'free') return { ...c, programId: 'free' };
      if (v === CUSTOM_PROGRAM_ID) return { ...c, programId: CUSTOM_PROGRAM_ID, custom: { ...DEFAULT_CUSTOM, ...c.custom } };
      const d = Number(v);
      const allowed = new Set(extrasFor(c.classKey, d).map((x) => x.id));
      return { ...c, distanceM: d, programId: programForDistance(c.programId, d), extras: (c.extras ?? []).filter((id) => allowed.has(id) || id.startsWith('egen-')) };
    });

  const setClass = (key: string | null) =>
    onChange((c) => {
      const allowed = new Set(extrasFor(key, distance).map((x) => x.id));
      return { ...c, classKey: key, extras: (c.extras ?? []).filter((id) => allowed.has(id) || id.startsWith('egen-')) };
    });

  const setScope = (v: string) =>
    onChange((c) => (v === SCOPE_CUSTOM ? { ...c, programId: CUSTOM_PROGRAM_ID, custom: { ...DEFAULT_CUSTOM, ...c.custom } } : { ...c, scope: v as ProgramScope }));

  const applySuggestion = (s: SetupSuggestion) => onChange((c) => applySetupSuggestion(c, s));

  const toggleExtra = (id: string) =>
    onChange((c) => {
      const list = c.extras ?? [];
      return { ...c, extras: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] };
    });

  const setAdjustment = (id: string, patch: ExtraAdjustment) =>
    onChange((c) => ({ ...c, extraAdjustments: { ...c.extraAdjustments, [id]: { ...c.extraAdjustments?.[id], ...patch } } }));

  const addCustomExtra = (x: CustomExtra) =>
    onChange((c) => ({ ...c, customExtras: [...(c.customExtras ?? []), x], extras: [...(c.extras ?? []), x.id] }));

  const removeCustomExtra = (id: string) =>
    onChange((c) => ({
      ...c,
      customExtras: (c.customExtras ?? []).filter((x) => x.id !== id),
      extras: (c.extras ?? []).filter((x) => x !== id),
    }));

  const setCustom = (patch: Partial<CustomProgramSpec>) =>
    onChange((c) => ({ ...c, custom: { ...DEFAULT_CUSTOM, ...c.custom, ...patch } }));

  const disciplineValue = mode === 'free' ? 'free' : mode === 'custom' ? CUSTOM_PROGRAM_ID : String(distance);
  const classHint = [
    preset ? CLASS_ORIGIN_LABELS[preset.origin] : null,
    variant ? `Klasserad: ${variant.label}` : classKey && tableProgram ? 'Klassen står ikke i tabellen – ingen standardoppsett' : preset ? null : 'Lest klassefelt endres ikke',
  ]
    .filter(Boolean)
    .join(' · ');
  const scopeHint = variant && !variant.omgang
    ? 'Klassen har ingen omgang – hovedskyting er hele programmet'
    : tableProgram && !variant
      ? 'Velg klasse først'
      : undefined;

  if (confirmed && complete) {
    return <ConfirmedChoice parts={choiceSummaryParts(classified, classification, classes)} onEdit={() => onConfirmedChange(false)} />;
  }

  return (
    <div className="p-4 space-y-4 border-b border-slate-100">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-900 mr-1">Velg program og klasse</h3>
        {program.ruleVersion === '2026' && <Badge tone="amber">Historisk 2026-definisjon</Badge>}
        {program.level === 'local' && <Badge tone="slate">{LEVEL_LABELS[program.level]}</Badge>}
      </div>

      {suggestions.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 space-y-2">
          <p className="flex items-center gap-2 text-xs font-medium text-amber-900">
            <Lightbulb className="w-4 h-4 text-amber-700 shrink-0" />
            {chosen
              ? 'Programforslaget er tatt i bruk. Det er ikke bekreftet før du trykker «Bekreft program» eller «Bekreft og lagre».'
              : suggestions.length > 1
                ? 'Flere program kan passe det avleste resultatet. Velg det riktige – ingenting brukes uten at du bekrefter.'
                : 'Programforslag fra avlest resultat. Brukes bare hvis du bekrefter.'}
          </p>
          {notes.common.length > 0 && (
            <ul aria-label="Felles for alle forslag" className="rounded-md border border-amber-200 bg-white/70 px-2.5 py-1.5 text-xs text-amber-800 space-y-0.5">
              {notes.common.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {chosen && (
            <SuggestionCard s={chosen} classes={classes} own={notes.own[suggestionKey(chosen)] ?? []} current onApply={applySuggestion} compact />
          )}
          {chosen && others.length > 0 ? (
            <details className="group">
              <summary className="flex min-h-[36px] cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-amber-900 hover:text-amber-950">
                <ChevronDown className="w-3.5 h-3.5 transition group-open:rotate-180" />
                Andre programforslag ({others.length})
              </summary>
              <div className="mt-1.5 space-y-2">
                {others.map((s) => (
                  <SuggestionCard key={suggestionKey(s)} s={s} classes={classes} own={notes.own[suggestionKey(s)] ?? []} current={false} onApply={applySuggestion} />
                ))}
              </div>
            </details>
          ) : (
            !chosen &&
            suggestions.map((s) => (
              <SuggestionCard key={suggestionKey(s)} s={s} classes={classes} own={notes.own[suggestionKey(s)] ?? []} current={choiceMatches(s, classification, classified)} onApply={applySuggestion} />
            ))
          )}
        </div>
      )}
      {(deviation || distanceInfo.origin === 'program') && (
        <p className="text-xs text-slate-600">
          {deviation ?? `Avstand ${distanceInfo.distanceM} m følger av programforslaget og er ikke avlest i ${noun}.`}
        </p>
      )}
      {preset?.origin === 'profile' && (
        <p className="text-xs text-slate-600">Klassen er hentet fra Min profil og er ikke avlest i {noun}. Du kan endre den; programmet er ikke bekreftet.</p>
      )}
      {preset?.note && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{preset.note}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <SelectField label="1. Disiplin og avstand" value={disciplineValue} onChange={setDiscipline}>
          {DISTANCES.map((d) => (
            <option key={d} value={d}>
              {d === 15 ? '15 m innendørs' : `${d} m bane`}
            </option>
          ))}
          <option value="free">Fritt oppsett / trening</option>
          <option value={CUSTOM_PROGRAM_ID}>Egendefinert program …</option>
        </SelectField>
        <SelectField label="2. DFS-klasse (ditt valg)" value={classKey ?? ''} onChange={(v) => setClass(v || null)} disabled={!dfsClasses} hint={classHint}>
          <option value="">{dfsClasses ? 'Ikke valgt' : 'Laster klasser …'}</option>
          {(tableProgram ? listedClasses : classes).map((c) => (
            <option key={c.class_key} value={c.class_key}>
              {classDisplayName(c)}
            </option>
          ))}
          {tableProgram && otherClasses.length > 0 && (
            <optgroup label="Ikke i programtabellen for valgt avstand">
              {otherClasses.map((c) => (
                <option key={c.class_key} value={c.class_key}>
                  {classDisplayName(c)}
                </option>
              ))}
            </optgroup>
          )}
        </SelectField>
        <SelectField
          label="3. Programalternativ"
          value={classification.programId}
          disabled={mode !== 'table'}
          onChange={(v) => onChange((c) => ({ ...c, programId: v, extras: findCatalogProgram(v)?.defaultExtras.length ? findCatalogProgram(v)!.defaultExtras : c.extras }))}
          hint={program.table ? `Tabell ${program.table.tableId}, s. ${program.table.printedPage}` : undefined}
        >
          {mode === 'table' ? (
            <>
              {alternatives.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.alternative ?? p.name}
                </option>
              ))}
              {!alternatives.some((p) => p.id === program.id) && <option value={program.id}>{program.name}</option>}
            </>
          ) : (
            <option value={classification.programId}>{program.name}</option>
          )}
        </SelectField>
        <SelectField
          label="4. Omfang"
          value={mode === 'custom' ? SCOPE_CUSTOM : effectiveScope(classification, classified)}
          disabled={mode === 'free' || (mode === 'table' && !variant)}
          onChange={setScope}
          hint={scopeHint}
        >
          {SCOPES.map((s) => (
            <option key={s} value={s}>
              {SCOPE_LABELS[s]}
            </option>
          ))}
          <option value={SCOPE_CUSTOM}>Egendefinert omfang …</option>
        </SelectField>
      </div>

      {quickPicks.length > 0 && (
        <div>
          <p className="text-xs font-medium text-slate-600 mb-1.5">Hurtigvalg{classKey ? ' for valgt klasse' : ''}</p>
          <div className="flex flex-wrap gap-1.5">
            {quickPicks.map(({ pick, programId, distanceM }) => {
              const active =
                classification.programId === programId && (programId === 'free' || effectiveScope(classification, classified) === pick.scope) && sameSet(pick.extras, extras);
              return (
                <button
                  key={pick.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange((c) => ({ ...c, programId, scope: pick.scope, distanceM: distanceM ?? c.distanceM, extras: pick.extras }))}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700'
                  }`}
                >
                  {pick.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {classification.programId === CUSTOM_PROGRAM_ID && <CustomProgramForm spec={{ ...DEFAULT_CUSTOM, ...classification.custom }} onChange={setCustom} />}

      {variant?.note && <p className="text-xs text-slate-600">{variant.note}</p>}

      <ExtrasSection
        classKey={classKey}
        distanceM={mode === 'table' ? distance : null}
        selected={extras}
        customExtras={customExtras}
        adjustments={classification.extraAdjustments ?? {}}
        onToggle={toggleExtra}
        onAdjust={setAdjustment}
        onAddCustom={addCustomExtra}
        onRemoveCustom={removeCustomExtra}
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          disabled={!complete}
          onClick={() => onConfirmedChange(true)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
        >
          <Check className="w-4 h-4" />
          Bekreft program
        </button>
        <p className="text-xs text-slate-500">
          {complete ? 'Resultatet er foreløpig til du bekrefter programmet.' : 'Velg en DFS-klasse som står i programtabellen først.'}
        </p>
      </div>
    </div>
  );
}

function SuggestionCard({
  s,
  classes,
  own,
  current,
  onApply,
  compact = false,
}: {
  s: SetupSuggestion;
  classes: { class_key: string; class_name: string }[];
  own: string[];
  current: boolean;
  onApply: (s: SetupSuggestion) => void;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 rounded-md bg-white/70 px-2.5 py-2">
      <div className="min-w-0 flex-1 text-xs text-amber-900">
        <p className="font-medium">
          {suggestionLabel(s)}
          {s.classKey && ` · ${classDisplayName(classes.find((c) => c.class_key === s.classKey) ?? { class_key: s.classKey, class_name: s.classKey })}`}
        </p>
        {!compact && s.reasons.length > 0 && <p className="text-amber-800">Grunnlag: {s.reasons.join(', ')}.</p>}
        {[...s.warnings, ...own].map((w, i) => (
          <p key={i} className="text-amber-700">
            {w}
          </p>
        ))}
      </div>
      {current ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          <Check className="w-3.5 h-3.5" /> Valgt nå
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onApply(s)}
          className="min-h-[32px] rounded-full bg-amber-700 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800 transition"
        >
          Bruk
        </button>
      )}
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  children,
  disabled,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={`${inputClass} mt-1`}>
        {children}
      </select>
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Badge({ tone, children }: { tone: 'slate' | 'green' | 'amber'; children: React.ReactNode }) {
  const tones = {
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    amber: 'border-amber-300 bg-amber-50 text-amber-800',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

export function VerificationBadge({ v, prefix }: { v: Verification; prefix?: string }) {
  const text = prefix ? `${prefix}: ${VERIFICATION_LABELS[v].toLowerCase()}` : VERIFICATION_LABELS[v];
  return v === 'verified' ? (
    <Badge tone="green">
      <ShieldCheck className="w-3 h-3" /> {text}
    </Badge>
  ) : (
    <Badge tone="amber">
      <ShieldAlert className="w-3 h-3" /> {text}
    </Badge>
  );
}

const numOrNull = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v)));

function CustomProgramForm({ spec, onChange }: { spec: CustomProgramSpec; onChange: (p: Partial<CustomProgramSpec>) => void }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 grid grid-cols-2 sm:grid-cols-5 gap-3">
      <label className="block col-span-2 sm:col-span-1">
        <span className="text-xs font-medium text-slate-600">Navn</span>
        <input value={spec.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="F.eks. Klubbmesterskap" className={`${inputClass} mt-1 bg-white`} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-slate-600">Skudd før omgang</span>
        <input type="number" min={1} value={spec.programShots} onChange={(e) => onChange({ programShots: Math.max(1, numOrNull(e.target.value) ?? 1) })} className={`${inputClass} mt-1 bg-white`} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-slate-600">Delresultater</span>
        <input
          defaultValue={spec.milestones.join(', ')}
          onBlur={(e) => onChange({ milestones: e.target.value.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0) })}
          placeholder="15, 20"
          className={`${inputClass} mt-1 bg-white`}
        />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-slate-600">Omgang (skudd)</span>
        <input type="number" min={0} value={spec.omgangShots ?? ''} onChange={(e) => onChange({ omgangShots: numOrNull(e.target.value) || null })} placeholder="Ingen" className={`${inputClass} mt-1 bg-white`} />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-slate-600">Omgangstid (sek)</span>
        <input type="number" min={0} value={spec.omgangTimeSeconds ?? ''} onChange={(e) => onChange({ omgangTimeSeconds: numOrNull(e.target.value) })} placeholder="Ikke satt" disabled={!spec.omgangShots} className={`${inputClass} mt-1 bg-white`} />
      </label>
    </div>
  );
}

function ExtrasSection({
  classKey,
  distanceM,
  selected,
  customExtras,
  adjustments,
  onToggle,
  onAdjust,
  onAddCustom,
  onRemoveCustom,
}: {
  classKey: string | null;
  distanceM: number | null;
  selected: string[];
  customExtras: CustomExtra[];
  adjustments: Record<string, ExtraAdjustment>;
  onToggle: (id: string) => void;
  onAdjust: (id: string, patch: ExtraAdjustment) => void;
  onAddCustom: (x: CustomExtra) => void;
  onRemoveCustom: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [shots, setShots] = useState('5');
  const [maxTime, setMaxTime] = useState('');
  const available = extrasFor(classKey, distanceM);

  const submit = () => {
    if (!name.trim()) return;
    onAddCustom({ id: `egen-${Date.now().toString(36)}`, name: name.trim(), maxShots: numOrNull(shots), maxTimeSeconds: numOrNull(maxTime) });
    setName('');
    setAdding(false);
  };

  return (
    <div>
      <p className="text-xs font-medium text-slate-600 mb-1.5">Tilleggskonkurranser (telles separat, aldri i hovedresultatet)</p>
      <div className="space-y-2">
        {available.map((x) => {
          const on = selected.includes(x.id);
          const adj = adjustments[x.id] ?? {};
          return (
            <div key={x.id} className={`rounded-lg border transition ${on ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-white'}`}>
              <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 cursor-pointer">
                <input type="checkbox" checked={on} onChange={() => onToggle(x.id)} className="h-4 w-4 accent-emerald-600" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium text-slate-900">{x.name}</span>
                  <span className="text-slate-600"> – tilleggskonkurranse</span>
                  {x.maxShots !== null && <span className="ml-1.5 text-xs text-slate-500">{x.maxShots} ekstra skudd</span>}
                </span>
              </label>
              {on && (
                <details className="group border-t border-emerald-200/70 px-3 py-2">
                  <summary className="flex min-h-[32px] cursor-pointer list-none items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
                    <ChevronDown className="w-3.5 h-3.5 transition group-open:rotate-180" />
                    Detaljer og lokal tilpasning{(adj.maxShots !== undefined || adj.maxTimeSeconds !== undefined || adj.note) && ' (registrert)'}
                  </summary>
                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    <p>
                      {x.maxShots ? `Maks ${x.maxShots} skudd` : 'Skuddantall ikke oppgitt'}
                      {x.maxTimeSeconds ? ` · maks ${formatSeconds(x.maxTimeSeconds)}` : ''} · {x.sighters ? 'med' : 'uten'} prøveskudd
                    </p>
                    <p>Rangering: {x.rankingText}</p>
                    <VerificationBadge v={x.verification} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Maks skudd</span>
                      <input type="number" min={1} value={adj.maxShots ?? ''} placeholder={String(x.maxShots ?? '')} onChange={(e) => onAdjust(x.id, { maxShots: e.target.value === '' ? undefined : numOrNull(e.target.value) })} className={`${inputClass} mt-0.5 bg-white`} />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Makstid (sek)</span>
                      <input type="number" min={1} value={adj.maxTimeSeconds ?? ''} placeholder={String(x.maxTimeSeconds ?? '')} onChange={(e) => onAdjust(x.id, { maxTimeSeconds: e.target.value === '' ? undefined : numOrNull(e.target.value) })} className={`${inputClass} mt-0.5 bg-white`} />
                    </label>
                    <label className="block col-span-2">
                      <span className="text-[11px] text-slate-500">Merknad</span>
                      <input value={adj.note ?? ''} onChange={(e) => onAdjust(x.id, { note: e.target.value || undefined })} placeholder="F.eks. 2 prøveskudd tillatt lokalt" className={`${inputClass} mt-0.5 bg-white`} />
                    </label>
                  </div>
                </details>
              )}
            </div>
          );
        })}
        {customExtras.map((x) => (
          <div key={x.id} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <input type="checkbox" checked={selected.includes(x.id)} onChange={() => onToggle(x.id)} className="h-4 w-4 accent-emerald-600" aria-label={x.name} />
            <span className="flex-1 text-sm">
              <span className="font-medium text-slate-900">{x.name}</span>{' '}
              <span className="text-xs text-slate-500">
                {x.maxShots ? `maks ${x.maxShots} skudd` : 'fritt antall skudd'}
                {x.maxTimeSeconds ? ` · maks ${formatSeconds(x.maxTimeSeconds)}` : ''} · egendefinert
              </span>
            </span>
            <button type="button" onClick={() => onRemoveCustom(x.id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition" aria-label={`Fjern ${x.name}`}>
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
        {adding ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 grid grid-cols-2 sm:grid-cols-[1fr_6rem_7rem_auto] gap-2 items-end">
            <label className="block col-span-2 sm:col-span-1">
              <span className="text-[11px] text-slate-500">Navn</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="F.eks. Klubbmester" className={`${inputClass} mt-0.5 bg-white`} />
            </label>
            <label className="block">
              <span className="text-[11px] text-slate-500">Maks skudd</span>
              <input type="number" min={1} value={shots} onChange={(e) => setShots(e.target.value)} className={`${inputClass} mt-0.5 bg-white`} />
            </label>
            <label className="block">
              <span className="text-[11px] text-slate-500">Makstid (sek)</span>
              <input type="number" min={1} value={maxTime} onChange={(e) => setMaxTime(e.target.value)} placeholder="Ingen" className={`${inputClass} mt-0.5 bg-white`} />
            </label>
            <div className="col-span-2 sm:col-span-1 flex gap-2">
              <button type="button" onClick={submit} disabled={!name.trim()} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition">
                Legg til
              </button>
              <button type="button" onClick={() => setAdding(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition">
                Avbryt
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 transition">
            <Plus className="w-3.5 h-3.5" /> Legg til egen tilleggskonkurranse
          </button>
        )}
      </div>
    </div>
  );
}
