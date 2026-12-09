import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, Copy, Loader2, Save } from 'lucide-react';
import { innerText, type ClassifiedScorecard } from '../../lib/scorecard/program';
import { withConfirmedCrops, type LabImage, type LabResult } from '../../lib/scorecard/lab-session';
import type { BuildResult } from '../../lib/scorecard/import-payload';
import type { SaveDraft } from '../../lib/scorecard/import-metadata';
import { choiceSummaryParts, saveProgramStatus, withProgramConfirmation } from '../../lib/scorecard/program-choice';
import {
  findDuplicates,
  preparePayload,
  runScorecardImport,
  supabaseImportBackend,
  type DuplicateCheck,
} from '../../lib/scorecard/import-service';
import type { Weapon } from '../../types/database';
import { SaveMetadataFields } from './SaveMetadataFields';

interface Props {
  image: LabImage;
  lab: LabResult;
  classified: ClassifiedScorecard;
  draft: SaveDraft;
  onDraftChange: (draft: SaveDraft) => void;
  activeUnavailable: boolean;
  weapons: Weapon[];
  hasValidationErrors: boolean;
  programConfirmed: boolean;
  classes: { class_key: string; class_name: string }[];
  onBack: () => void;
  onDone: (sessionId: string) => void;
}

type Phase = { kind: 'editing' } | { kind: 'importing' } | { kind: 'failed'; message: string; duplicateSessionId: string | null };

const summaryUrl = (id: string) => `/training/session/${id}/summary`;

export function ImportSaveStep({ image, lab, classified, draft, onDraftChange, activeUnavailable, weapons, hasValidationErrors, programConfirmed, classes, onBack, onDone }: Props) {
  const result = useMemo(() => withConfirmedCrops(lab.current, lab.crops), [lab.current, lab.crops]);
  const programStatus = useMemo(() => saveProgramStatus(classified, programConfirmed), [classified, programConfirmed]);
  const classification = useMemo(() => withProgramConfirmation(lab.classification, programStatus), [lab.classification, programStatus]);
  const [acceptDeviations, setAcceptDeviations] = useState(false);
  const [built, setBuilt] = useState<BuildResult | null>(null);
  const [dupes, setDupes] = useState<DuplicateCheck | null | 'failed'>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'editing' });
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const options = useMemo(
    () => ({ sessionType: draft.sessionType, title: draft.title, sessionDate: draft.sessionDate, weaponId: draft.weaponId || null, notes: draft.notes.trim() || null }),
    [draft],
  );

  useEffect(() => {
    let cancelled = false;
    preparePayload(result, classified, classification, options).then((b) => !cancelled && setBuilt(b));
    return () => {
      cancelled = true;
    };
  }, [result, classified, classification, options]);

  const fingerprint = built?.ok ? built.payload.result_fingerprint : null;
  useEffect(() => {
    if (!fingerprint) return;
    let cancelled = false;
    setDupes(null);
    findDuplicates(supabaseImportBackend, image.info.sha256, fingerprint).then((d) => !cancelled && setDupes(d ?? 'failed'));
    return () => {
      cancelled = true;
    };
  }, [fingerprint, image.info.sha256]);

  const exactDuplicate = dupes && dupes !== 'failed' ? dupes.exactSessionId : null;
  const possible = dupes && dupes !== 'failed' ? dupes.possibleSessionIds : [];
  const importing = phase.kind === 'importing';
  const canSave = programStatus.ok && !!built?.ok && !exactDuplicate && dupes !== null && (!hasValidationErrors || acceptDeviations) && !importing;

  const save = async () => {
    if (!built?.ok || !canSave) return;
    setPhase({ kind: 'importing' });
    const outcome = await runScorecardImport(supabaseImportBackend, { image, lab, payload: built.payload, idempotencyKey });
    if (outcome.ok) onDone(outcome.sessionId);
    else setPhase({ kind: 'failed', message: outcome.message, duplicateSessionId: outcome.duplicateSessionId });
  };

  const counts = built?.ok ? built.counts : null;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <button
        type="button"
        onClick={onBack}
        disabled={importing}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition disabled:opacity-50"
      >
        <ArrowLeft className="w-4 h-4" />
        Tilbake til kontroll
      </button>

      <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Lagre som</h2>
        <SaveMetadataFields result={result} draft={draft} onChange={onDraftChange} weapons={weapons} disabled={importing} activeUnavailable={activeUnavailable} showNotes />
        <p className="text-xs text-slate-500">Skuddene trekkes ikke fra ammunisjon eller våpentelleren ved import.</p>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Dette lagres</h2>
        {!built ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Kontrollerer …
          </p>
        ) : !built.ok ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            <p className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Rett dette før lagring
            </p>
            <ul className="mt-1 list-disc pl-6 space-y-0.5">
              {built.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3 text-center">
              <Stat label="Poeng" value={`${counts!.mainScore}`} />
              <Stat label="Innertiere" value={counts!.mainInnerKnown ? `${counts!.mainInner}` : 'ukjent'} />
              <Stat label="Tellende skudd" value={`${counts!.counting}`} />
            </div>
            <dl className="text-sm text-slate-700 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-slate-500">Program</dt>
              <dd>{classified.program.name}</dd>
              {classified.milestones.map((m) => (
                <Row key={m.key} label={m.label} value={`${m.sum}/${innerText(m)} (${m.shots} skudd)`} />
              ))}
              {classified.omgang && <Row label="Omgang" value={`${classified.omgang.sum}/${innerText(classified.omgang)}`} />}
              {classified.extras.map((x) => (
                <Row key={x.key} label={x.name} value={`${x.sum}/${innerText(x)} – holdes utenfor hovedresultatet`} />
              ))}
              <Row label="Prøveskudd" value={counts!.sighters === null ? 'Ingen' : `${counts!.sighters} – teller ikke`} />
              {counts!.aggregateSeries > 0 && <Row label="Kun seriesum" value={`${counts!.aggregateSeries} serier uten enkeltskudd`} />}
            </dl>
            {built.omittedSeries.length > 0 && <p className="text-xs text-slate-500">Tomme prøveserier lagres ikke: {built.omittedSeries.join(', ')}.</p>}
          </div>
        )}
      </section>

      {exactDuplicate && (
        <Notice tone="red" icon={Copy} title="Dette resultatbildet er allerede importert">
          <Link to={summaryUrl(exactDuplicate)} className="font-semibold underline">Åpne den lagrede økten</Link>
        </Notice>
      )}
      {!exactDuplicate && possible.length > 0 && (
        <Notice tone="amber" icon={AlertTriangle} title="Mulig duplikat">
          En lagret økt har samme dato, skytter og resultat.{' '}
          <Link to={summaryUrl(possible[0])} className="font-semibold underline">Se økten</Link>. Du kan likevel lagre.
        </Notice>
      )}
      {dupes === 'failed' && <Notice tone="amber" icon={AlertTriangle} title="Kunne ikke se etter duplikater">Du kan likevel lagre; samme bilde blir aldri lagret to ganger.</Notice>}

      {hasValidationErrors && built?.ok && (
        <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <input type="checkbox" checked={acceptDeviations} onChange={(e) => setAcceptDeviations(e.target.checked)} className="mt-0.5 w-4 h-4 accent-amber-600" />
          Summene i kilden stemmer ikke med skuddene. Jeg har kontrollert dem, og skuddene lagres som de står.
        </label>
      )}

      <ProgramLine status={programStatus} parts={choiceSummaryParts(classified, lab.classification, classes)} />

      {phase.kind === 'failed' && (
        <Notice tone="red" icon={AlertCircle} title="Lagringen feilet">
          {phase.message}
          {phase.duplicateSessionId && (
            <>
              {' '}
              <Link to={summaryUrl(phase.duplicateSessionId)} className="font-semibold underline">Åpne økten</Link>
            </>
          )}
        </Notice>
      )}

      <button
        type="button"
        onClick={save}
        disabled={!canSave}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white font-semibold py-3.5 shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed"
      >
        {importing ? <Loader2 className="w-5 h-5 animate-spin" /> : phase.kind === 'failed' ? <Save className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
        {importing ? 'Lagrer …' : phase.kind === 'failed' ? 'Prøv igjen' : 'Bekreft og lagre'}
      </button>
    </div>
  );
}

export function ProgramLine({ status, parts }: { status: ReturnType<typeof saveProgramStatus>; parts: string[] }) {
  return (
    <div role="status" className={`rounded-lg border px-3 py-2.5 text-sm ${status.ok ? 'border-slate-200 bg-slate-50 text-slate-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
      <p className="font-semibold">Program · {parts.join(' · ')}</p>
      <p className="text-xs mt-0.5">{status.text}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 py-3">
      <p className="text-xl font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500 mt-0.5">{label}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function Notice({ tone, icon: Icon, title, children }: { tone: 'red' | 'amber'; icon: typeof AlertCircle; title: string; children: React.ReactNode }) {
  const cls = tone === 'red' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900';
  return (
    <div className={`rounded-lg border px-3 py-2.5 text-sm ${cls}`}>
      <p className="flex items-center gap-2 font-semibold">
        <Icon className="w-4 h-4 shrink-0" />
        {title}
      </p>
      <p className="mt-1 pl-6">{children}</p>
    </div>
  );
}
