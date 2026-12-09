import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, ArrowLeft, Copy, Loader2, Save } from 'lucide-react';
import type { ClassificationInput, ClassifiedScorecard } from '../../lib/scorecard/program';
import { payloadSourceOf, type BuildResult, type ImportOptions } from '../../lib/scorecard/import-payload';
import type { SaveDraft } from '../../lib/scorecard/import-metadata';
import { SaveMetadataFields } from './SaveMetadataFields';
import { preparePayload, supabaseImportBackend } from '../../lib/scorecard/import-service';
import { finalizeCollection, findCollectionDuplicates, retargetCollection, type CollectionDuplicates, type CollectionMode } from '../../lib/scorecard/collection-service';
import type { ScorecardResult } from '../../lib/scorecard/types';
import type { TrainingSession, Weapon } from '../../types/database';
import { ProgramLine } from './ImportSaveStep';
import { choiceSummaryParts, saveProgramStatus, withProgramConfirmation } from '../../lib/scorecard/program-choice';
import { programCompleteness } from '../../lib/scorecard/result-completeness';

interface Props {
  mode: CollectionMode;
  importId: string;
  target: TrainingSession | null;
  result: ScorecardResult;
  classified: ClassifiedScorecard;
  classification: ClassificationInput;
  mixedSource: boolean;
  draft: SaveDraft;
  onDraftChange: (draft: SaveDraft) => void;
  activeUnavailable: boolean;
  weapons: Weapon[];
  hasValidationErrors: boolean;
  programConfirmed: boolean;
  classes: { class_key: string; class_name: string }[];
  onBack: () => void;
  onDone: (sessionId: string) => void;
  /** The collection now supplements an existing session instead of creating a new one. */
  onRetargeted: (sessionId: string, mode: CollectionMode) => void;
}

const summaryUrl = (id: string) => `/training/session/${id}/summary`;

/** One transactional save. A refused save leaves the images in place so the result can be corrected. */
export function CollectionSaveStep({ mode, importId, target, result, classified, classification: chosen, mixedSource, draft, onDraftChange, activeUnavailable, weapons, hasValidationErrors, programConfirmed, classes, onBack, onDone, onRetargeted }: Props) {
  const programStatus = useMemo(() => saveProgramStatus(classified, programConfirmed), [classified, programConfirmed]);
  const classification = useMemo(() => withProgramConfirmation(chosen, programStatus), [chosen, programStatus]);
  const supplement = mode !== 'new_session';
  const [acceptDeviations, setAcceptDeviations] = useState(false);
  const [built, setBuilt] = useState<BuildResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dupes, setDupes] = useState<CollectionDuplicates | null | 'failed'>(null);
  const [separate, setSeparate] = useState(false);
  const [retargeting, setRetargeting] = useState(false);

  const options = useMemo<ImportOptions>(
    () =>
      supplement && target
        ? { sessionType: target.session_type === 'range_match' ? 'range_match' : 'training', title: target.title, sessionDate: target.session_date, weaponId: target.weapon_id, notes: null }
        : { sessionType: draft.sessionType, title: draft.title, sessionDate: draft.sessionDate, weaponId: draft.weaponId || null, notes: null },
    [supplement, target, draft],
  );

  useEffect(() => {
    let cancelled = false;
    const stored = { ...result, completeness: programCompleteness(result, classified) };
    preparePayload(stored, classified, classification, options, { source: payloadSourceOf(stored, mixedSource) }).then((b) => !cancelled && setBuilt(b));
    return () => {
      cancelled = true;
    };
  }, [result, classified, classification, options, mixedSource]);

  const fingerprint = built?.ok ? built.payload.result_fingerprint : null;
  useEffect(() => {
    if (!fingerprint) return;
    let cancelled = false;
    setDupes(null);
    findCollectionDuplicates(supabaseImportBackend, importId, fingerprint).then((d) => !cancelled && setDupes(d ?? 'failed'));
    return () => {
      cancelled = true;
    };
  }, [importId, fingerprint]);

  const exact = dupes && dupes !== 'failed' ? dupes.exact : [];
  const exactSession = exact.find((e) => e.sessionId)?.sessionId ?? null;
  // A supplement adds to a chosen session on purpose; matching results elsewhere are only relevant for new sessions.
  const possible = !supplement && dupes && dupes !== 'failed' ? dupes.possibleSessionIds : [];
  const busy = saving || retargeting;

  const canSave =
    programStatus.ok && !!built?.ok && dupes !== null && exact.length === 0 && (possible.length === 0 || separate) && (!hasValidationErrors || acceptDeviations) && !busy && (!supplement || !!target);

  const supplementInstead = async (sessionId: string) => {
    setRetargeting(true);
    setError(null);
    const r = await retargetCollection(supabaseImportBackend, importId, sessionId);
    setRetargeting(false);
    if (r.ok) onRetargeted(sessionId, r.value.mode);
    else setError(r.message);
  };

  const save = async () => {
    if (!built?.ok || !canSave) return;
    setSaving(true);
    setError(null);
    const outcome = await finalizeCollection(supabaseImportBackend, importId, built.payload);
    if (outcome.ok) onDone(outcome.sessionId);
    else {
      setError(outcome.message);
      setSaving(false);
    }
  };

  const counts = built?.ok ? built.counts : null;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <button type="button" onClick={onBack} disabled={saving} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition disabled:opacity-50">
        <ArrowLeft className="w-4 h-4" />
        Tilbake til kontroll
      </button>

      <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
        {supplement ? (
          <div>
            <h2 className="text-base font-semibold text-slate-900">Legges til i økten</h2>
            <p className="text-sm text-slate-700 mt-1">{target ? `${target.title} · ${new Date(`${target.session_date}T12:00:00`).toLocaleDateString('nb-NO')}` : 'Økten kunne ikke hentes.'}</p>
            <p className="text-xs text-slate-500 mt-1">Seriene legges etter seriene som allerede finnes. Ingenting du har registrert fra før blir endret.</p>
          </div>
        ) : (
          <>
            <h2 className="text-base font-semibold text-slate-900">Lagre som ny økt</h2>
            <SaveMetadataFields result={result} draft={draft} onChange={onDraftChange} weapons={weapons} disabled={saving} activeUnavailable={activeUnavailable} />
          </>
        )}
      </section>

      {built && !built.ok && (
        <ul className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 space-y-1">
          {built.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}

      {counts && (
        <p className="text-sm text-slate-600">
          {built?.ok ? built.payload.series.length : 0} serier lagres, {counts.aggregateSeries > 0 ? `${counts.aggregateSeries} av dem bare som seriesum. ` : ''}Ammunisjon trekkes ikke fra beholdningen.
        </p>
      )}

      {exact.length > 0 && (
        <Notice tone="red" icon={Copy} title={exact.length === 1 ? 'Et av bildene er allerede brukt i en lagret økt' : `${exact.length} av bildene er allerede brukt i lagrede økter`}>
          Samme bilde lagres aldri to ganger. Gå tilbake og fjern bildet, eller åpne økten det er lagret i.
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {exactSession && (
              <Link to={summaryUrl(exactSession)} className="font-semibold underline">
                Åpne eksisterende økt
              </Link>
            )}
            <button type="button" onClick={onBack} className="font-semibold underline">
              Avbryt og gå tilbake
            </button>
          </span>
        </Notice>
      )}
      {exact.length === 0 && possible.length > 0 && (
        <Notice tone="amber" icon={AlertTriangle} title="Mulig duplikat">
          {possible.length === 1 ? 'En lagret økt' : `${possible.length} lagrede økter`} har samme dato, skytter og resultat. To økter kan godt ha samme poengsum – velg hva du vil gjøre.
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <Link to={summaryUrl(possible[0])} className="font-semibold underline">
              Åpne eksisterende økt
            </Link>
            <button type="button" onClick={() => void supplementInstead(possible[0])} disabled={busy} className="font-semibold underline disabled:opacity-50">
              {retargeting ? 'Bytter …' : 'Suppler eksisterende økt'}
            </button>
            <button type="button" onClick={onBack} disabled={busy} className="font-semibold underline disabled:opacity-50">
              Avbryt
            </button>
          </span>
          <label className="mt-2 flex items-start gap-2">
            <input type="checkbox" checked={separate} onChange={(e) => setSeparate(e.target.checked)} disabled={busy} className="mt-0.5 w-4 h-4 accent-amber-600" />
            Bekreft at dette er en ny, separat økt
          </label>
        </Notice>
      )}
      {dupes === 'failed' && (
        <Notice tone="amber" icon={AlertTriangle} title="Kunne ikke se etter duplikater">
          Du kan likevel lagre; samme bilde blir aldri lagret to ganger.
        </Notice>
      )}

      {hasValidationErrors && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <input type="checkbox" checked={acceptDeviations} onChange={(e) => setAcceptDeviations(e.target.checked)} className="mt-0.5" />
          Resultatet har avvik. Jeg har kontrollert verdiene og vil lagre likevel.
        </label>
      )}

      <ProgramLine status={programStatus} parts={choiceSummaryParts(classified, chosen, classes)} />

      {error && (
        <p role="alert" className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={!canSave}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white font-semibold py-3.5 shadow-lg shadow-emerald-600/25 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-50 disabled:shadow-none"
      >
        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
        {supplement ? 'Bekreft og legg til' : 'Bekreft og lagre'}
      </button>
    </div>
  );
}

function Notice({ tone, icon: Icon, title, children }: { tone: 'red' | 'amber'; icon: typeof AlertCircle; title: string; children: React.ReactNode }) {
  const cls = tone === 'red' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900';
  return (
    <div role="status" className={`rounded-lg border px-3 py-2.5 text-sm ${cls}`}>
      <p className="flex items-center gap-2 font-semibold">
        <Icon className="w-4 h-4 shrink-0" />
        {title}
      </p>
      <div className="mt-1 pl-6">{children}</div>
    </div>
  );
}
