import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Images, ListChecks, Loader2, PenLine, Plus, Trash2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ScorecardSeriesCard } from '../components/scorecard-lab/ScorecardSeriesCard';
import { ScorecardSeriesGrid } from '../components/scorecard-lab/ScorecardSeriesGrid';
import { ScorecardSeriesViewer } from '../components/scorecard-lab/ScorecardSeriesViewer';
import { ScorecardSummary } from '../components/scorecard-lab/ScorecardSummary';
import { ScorecardValidationPanel } from '../components/scorecard-lab/ScorecardValidationPanel';
import { ReviewDetails } from '../components/scorecard-lab/ReviewDetails';
import { ImportPanelPicker } from '../components/scorecard-import/ImportPanelPicker';
import { ImportCompletenessNote } from '../components/scorecard-import/ImportCompletenessNote';
import { CollectionImages } from '../components/scorecard-import/CollectionImages';
import { CollectionConflicts } from '../components/scorecard-import/CollectionConflicts';
import { CollectionSaveStep } from '../components/scorecard-import/CollectionSaveStep';
import { useResultCollection } from '../components/scorecard-import/useResultCollection';
import { useAuth } from '../contexts/AuthContext';
import { useActiveSetup } from '../contexts/ActiveSetupContext';
import { initialSaveDraft, weaponPreselection, type SaveDraft } from '../lib/scorecard/import-metadata';
import { useAppBack } from '../lib/use-app-back';
import { getUserWeapons } from '../lib/active-setup-service';
import { getTrainingSession } from '../lib/training-session-service';
import { getAllShooterClassSetups, type ShooterClassSetup } from '../lib/dfs-class-config';
import { getProfileClass, type ProfileClass } from '../lib/scorecard/profile-class';
import { presetClassFor, type ClassPreset } from '../lib/scorecard/program-choice';
import { getAiClientConfig } from '../lib/scorecard/ai-client';
import { consolidate, type Resolutions } from '../lib/scorecard/consolidation';
import type { CollectionMode } from '../lib/scorecard/collection-service';
import { aiCropsFromResult, applyCropOverrides, cropsFromResult, withConfirmedCrops, type CropRect, type ViewImage } from '../lib/scorecard/lab-session';
import { ScorecardCropDialog } from '../components/scorecard-lab/ScorecardCropDialog';
import { ResultKindChoice } from '../components/scorecard-import/ResultKindChoice';
import { allowsRangeScoring, detectResultKind, effectiveResultKind, type ResultKind } from '../lib/scorecard/field-result';
import { addSeries, addShot, removeSeries, removeShot, updateSeries, updateShot } from '../lib/scorecard/editing';
import { createEmptyScorecard } from '../lib/scorecard/factory';
import { classifyScorecard, initialClassification, type ClassificationInput } from '../lib/scorecard/program';
import { missingDirectionCount, validateScorecard } from '../lib/scorecard/validation';
import type { ScorecardResult } from '../lib/scorecard/types';
import type { TrainingSession, Weapon } from '../types/database';

const MODES: CollectionMode[] = ['new_session', 'supplement_active', 'supplement_saved'];
const NO_CHANGES = new Set<string>();

type Step = 'collect' | 'review' | 'save';

export function ResultImageCollection() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rawMode = params.get('mode') as CollectionMode | null;
  const mode: CollectionMode = rawMode && MODES.includes(rawMode) ? rawMode : 'new_session';
  const sessionId = mode === 'new_session' ? null : params.get('session');
  const initialType = params.get('type') === 'range_match' ? 'range_match' : 'training';
  const backTo = mode === 'supplement_active' && sessionId ? `/training/session/${sessionId}` : mode === 'supplement_saved' && sessionId ? `/training/session/${sessionId}/summary` : '/training';
  const goBack = useAppBack(backTo);

  const collection = useResultCollection(mode, sessionId);
  const { items, readings, panelChoices } = collection;
  const [step, setStep] = useState<Step>('collect');
  const [resolutions, setResolutions] = useState<Resolutions>({});
  const [confirmed, setConfirmed] = useState<ScorecardResult | null>(null);
  const [edited, setEdited] = useState<ScorecardResult | null>(null);
  const [classification, setClassification] = useState<ClassificationInput>(initialClassification);
  const [programConfirmed, setProgramConfirmed] = useState(false);
  const [panelFor, setPanelFor] = useState<string | null>(null);
  const [viewerFor, setViewerFor] = useState<string | null>(null);
  const [cropFor, setCropFor] = useState<string | null>(null);
  const [cropOverrides, setCropOverrides] = useState<Record<string, CropRect | null>>({});
  const [kindChoice, setKindChoice] = useState<ResultKind | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [target, setTarget] = useState<TrainingSession | null | 'loading' | 'invalid'>(sessionId ? 'loading' : null);
  const [weapons, setWeapons] = useState<Weapon[]>([]);
  const { activeSetup } = useActiveSetup();
  const [draft, setDraft] = useState<SaveDraft | null>(null);
  const [dfsClasses, setDfsClasses] = useState<ShooterClassSetup[] | null>(null);
  const [profile, setProfile] = useState<ProfileClass | null>(null);
  const [classPreset, setClassPreset] = useState<ClassPreset | null>(null);
  const classTouched = useRef(false);
  const aiAvailable = useMemo(() => getAiClientConfig().enabled, []);
  const targetSession = target && typeof target === 'object' ? target : null;
  const weaponPick = useMemo(
    () =>
      weaponPreselection(weapons, {
        sessionWeaponId: targetSession?.status === 'completed' ? targetSession.weapon_id : null,
        ongoingWeaponId: targetSession?.status === 'active' ? targetSession.weapon_id : null,
        activeWeaponId: activeSetup?.weapon_id,
      }),
    [weapons, targetSession, activeSetup],
  );

  useEffect(() => {
    let cancelled = false;
    getAllShooterClassSetups()
      .then((l) => !cancelled && setDfsClasses(l))
      .catch(() => !cancelled && setDfsClasses([]));
    if (user) getUserWeapons(user.id).then((l) => !cancelled && setWeapons(l)).catch(() => undefined);
    if (user) getProfileClass(user.id).then((p) => !cancelled && setProfile(p)).catch(() => !cancelled && setProfile({ classKey: null, name: null }));
    else setProfile({ classKey: null, name: null });
    if (sessionId) {
      setTarget('loading');
      getTrainingSession(sessionId).then((s) => {
        if (cancelled) return;
        const wanted = mode === 'supplement_active' ? ['active', 'completed'] : ['completed'];
        setTarget(s && wanted.includes(s.status) ? s : 'invalid');
      });
    }
    return () => {
      cancelled = true;
    };
  }, [user, sessionId, mode]);

  const observations = useMemo(
    () => items.filter((i) => readings[i.id]).map((i) => ({ imageId: i.id, imageOrder: i.order, result: readings[i.id].result })),
    [items, readings],
  );
  const readingKey = observations.map((o) => readings[o.imageId].observationId).join(',');

  // A new or removed reading rebuilds the result; what the user already edited is kept as confirmed values.
  useEffect(() => {
    setEdited((e) => {
      if (e) setConfirmed(e);
      return null;
    });
    setProgramConfirmed(false);
  }, [readingKey]);

  const consolidation = useMemo(() => (observations.length > 0 ? consolidate(observations, resolutions, confirmed) : null), [observations, resolutions, confirmed]);
  const result = edited ?? consolidation?.result ?? null;
  const validation = useMemo(() => (result ? validateScorecard(result) : null), [result]);
  const classified = useMemo(() => (result ? classifyScorecard(result, classification) : null), [result, classification]);
  const unresolved = edited ? 0 : consolidation?.unresolved ?? 0;
  const detectedKind = result ? detectResultKind(result) : 'ukjent';
  const resultKind = effectiveResultKind(detectedKind, kindChoice);
  const rangeAllowed = allowsRangeScoring(resultKind);

  // The class is preselected until the user picks one; a preset never confirms the program.
  useEffect(() => {
    if (!result || !dfsClasses || !profile || target === 'loading' || classTouched.current || classification.classKey) return;
    const preset = presetClassFor(result, classification, {
      sessionClass: targetSession?.class_code ?? null,
      profileClass: profile.classKey,
      profileName: profile.name,
      classes: dfsClasses,
    });
    if (!preset) return;
    setClassification((c) => (c.classKey ? c : { ...c, classKey: preset.classKey }));
    setClassPreset(preset);
  }, [result, dfsClasses, profile, target, targetSession, classification]);

  const changeClassification = (update: (c: ClassificationInput) => ClassificationInput) =>
    setClassification((c) => {
      const next = update(c);
      if (next.classKey !== c.classKey) classTouched.current = true;
      return next;
    });

  const { loadImages } = collection;
  const readImageIds = observations.map((o) => o.imageId).join(',');
  useEffect(() => {
    if (step === 'review' && readImageIds) void loadImages(readImageIds.split(','));
  }, [step, readImageIds, loadImages]);

  // The reader's suggestions, replaced only by crops the user drew; a missing crop is never constructed.
  const suggestions = useMemo(() => (result ? aiCropsFromResult(result) : {}), [result]);
  const crops = useMemo(() => (result ? applyCropOverrides(cropsFromResult(result), cropOverrides) : {}), [result, cropOverrides]);
  const savedResult = useMemo(() => (result ? withConfirmedCrops(result, crops) : null), [result, crops]);
  const imageFor = useCallback(
    (seriesId: string): ViewImage | null => {
      const source = result?.series.find((s) => s.id === seriesId)?.sourceImageId;
      const local = source ? items.find((i) => i.id === source)?.local : null;
      return local ? { url: local.url, info: local.info } : null;
    },
    [result, items],
  );

  const edit = (update: (r: ScorecardResult) => ScorecardResult) => result && setEdited(update(result));
  const issuesFor = (seriesId: string) => validation?.issues.filter((i) => i.seriesId === seriesId) ?? [];
  const panelItem = panelFor ? items.find((i) => i.id === panelFor) : null;
  const panelChoice = panelFor ? panelChoices[panelFor] : null;

  if (sessionId && target === 'invalid') {
    return (
      <Layout>
        <div className="max-w-xl mx-auto py-16 text-center">
          <p className="font-semibold text-slate-900">Økten kan ikke suppleres herfra</p>
          <p className="text-sm text-slate-600 mt-1">Aktive økter suppleres fra den aktive økten, lagrede fra historikken.</p>
          <button type="button" onClick={goBack} className="mt-4 text-sm font-semibold text-emerald-700 hover:underline">
            Tilbake
          </button>
        </div>
      </Layout>
    );
  }

  const heading = mode === 'new_session' ? 'Importer resultater fra ett eller flere bilder.' : 'Legg resultatbilder til økten.';

  return (
    <Layout>
      <div className="max-w-5xl mx-auto pb-24 md:pb-8">
        <button type="button" onClick={goBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4 transition">
          <ArrowLeft className="w-4 h-4" />
          Tilbake
        </button>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center">
            <Images className="w-6 h-6 text-emerald-600" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">AI-Resultatimport</h1>
            <p className="text-slate-600 text-sm">{heading}</p>
          </div>
        </div>

        {collection.phase === 'starting' || target === 'loading' ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : step === 'save' && savedResult && classified && validation && collection.importId && draft ? (
          <CollectionSaveStep
            mode={mode}
            importId={collection.importId}
            target={target && typeof target === 'object' ? target : null}
            result={savedResult}
            classified={classified}
            classification={classification}
            mixedSource={consolidation?.mixedSource ?? false}
            draft={draft}
            onDraftChange={setDraft}
            activeUnavailable={weaponPick.activeUnavailable}
            weapons={weapons}
            hasValidationErrors={validation.status === 'errors'}
            programConfirmed={programConfirmed}
            classes={dfsClasses ?? []}
            onBack={() => setStep('review')}
            onDone={(id) => {
              collection.finished();
              navigate(mode === 'supplement_active' ? `/training/session/${id}` : `/training/session/${id}/summary`, { replace: true });
            }}
            onRetargeted={(id, nextMode) => {
              collection.moved(nextMode, id);
              navigate(`/training/result-images?mode=${nextMode}&session=${id}`, { replace: true });
            }}
          />
        ) : step === 'review' && result && classified && validation ? (
          <div className="max-w-3xl mx-auto space-y-4">
            <button type="button" onClick={() => setStep('collect')} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition">
              <ArrowLeft className="w-4 h-4" />
              Tilbake til bildene
            </button>
            <ImportCompletenessNote
              result={result}
              validation={validation}
              imageCount={observations.length}
              conflictCount={consolidation && !edited ? consolidation.conflicts.length : undefined}
              onSourceChange={(sourceDetection) => edit((r) => ({ ...r, sourceDetection }))}
            />
            <ResultKindChoice detected={detectedKind} value={resultKind} onChange={setKindChoice} />
            {consolidation && !edited && (
              <CollectionConflicts consolidation={consolidation} resolutions={resolutions} onResolve={(id, choice) => setResolutions((r) => ({ ...r, [id]: choice }))} />
            )}
            {edited && consolidation && consolidation.conflicts.length > 0 && (
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                Du har rettet resultatet. Rettelsene beholdes hvis du leser flere bilder.{' '}
                <button type="button" onClick={() => setEdited(null)} className="font-semibold underline">
                  Gå tilbake til sammenstillingen
                </button>
              </p>
            )}
            <ScorecardSummary
              result={result}
              classified={classified}
              classification={classification}
              dfsClasses={dfsClasses}
              onClassificationChange={changeClassification}
              programConfirmed={programConfirmed}
              onProgramConfirmedChange={setProgramConfirmed}
              classPreset={classPreset}
            />
            <ScorecardSeriesGrid series={result.series} classified={classified} image={null} imageFor={imageFor} crops={crops} onEditCrop={setCropFor} onOpen={setViewerFor} programConfirmed={programConfirmed} missingImageText="Originalbilde ikke tilgjengelig" />
            {viewerFor && (
              <ScorecardSeriesViewer
                series={result.series}
                classified={classified}
                image={null}
                imageFor={imageFor}
                editable
                crops={crops}
                initialSeriesId={viewerFor}
                suspended={cropFor !== null}
                onEditCrop={setCropFor}
                missingImageText="Originalbilde ikke tilgjengelig"
                onClose={() => setViewerFor(null)}
              />
            )}
            <ScorecardValidationPanel
              validation={validation}
              reportedTotal={result.reportedTotal}
              reportedInnerTens={result.reportedInnerTens}
              onReportedChange={(patch) => edit((r) => ({ ...r, ...patch }))}
              missingDirections={missingDirectionCount(result)}
            />
            <h2 className="pt-2 text-sm font-semibold text-slate-900">Serier og skudd</h2>
            {result.series.map((s, i) => (
              <ScorecardSeriesCard
                key={s.id}
                series={s}
                calc={validation.series[i]}
                issues={issuesFor(s.id)}
                changedShotIds={NO_CHANGES}
                classified={classified.series[i]}
                override={classification.overrides[s.id] ?? {}}
                onOverride={(update) => setClassification((c) => ({ ...c, overrides: { ...c.overrides, [s.id]: update(c.overrides[s.id] ?? {}) } }))}
                image={imageFor(s.id)}
                crop={crops[s.id] ?? null}
                onEditCrop={() => setCropFor(s.id)}
                onSeriesChange={(patch) => edit((r) => updateSeries(r, s.id, patch))}
                onShotChange={(shotId, patch) => edit((r) => updateShot(r, s.id, shotId, patch))}
                onAddShot={() => edit((r) => addShot(r, s.id))}
                onRemoveShot={(shotId) => edit((r) => removeShot(r, s.id, shotId))}
                onRemoveSeries={() => edit((r) => removeSeries(r, s.id))}
              />
            ))}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => edit((r) => addSeries(r, 'counting'))} className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">
                <Plus className="w-4 h-4" />
                Tellende serie
              </button>
              <button type="button" onClick={() => edit((r) => addSeries(r, 'sighter'))} className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">
                <Plus className="w-4 h-4" />
                Prøveskudd
              </button>
            </div>
            <ReviewDetails result={result} classified={classified} classification={classification} dfsClasses={dfsClasses} readingNotes={consolidation && !edited ? consolidation.notes : []} />
            <div className="sticky bottom-20 md:bottom-4 z-10 pt-2">
              <button
                type="button"
                disabled={unresolved > 0 || !rangeAllowed}
                onClick={() => {
                  setDraft((d) => d ?? initialSaveDraft(result, initialType, weaponPick));
                  setStep('save');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white font-semibold py-3.5 shadow-lg shadow-emerald-600/25 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-50 disabled:shadow-none"
              >
                {!rangeAllowed ? 'Kan ikke lagres som banestevne' : unresolved > 0 ? `Velg verdi for ${unresolved} avvik først` : 'Gå videre til lagring'}
                {unresolved === 0 && rangeAllowed && <ArrowRight className="w-5 h-5" />}
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-4">
            {collection.error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {collection.error}
              </p>
            )}
            <CollectionImages
              items={items}
              readings={readings}
              pendingPanels={new Set(Object.keys(panelChoices))}
              adding={collection.adding}
              aiAvailable={aiAvailable}
              onAdd={collection.addFiles}
              onRead={collection.read}
              onRemove={collection.remove}
              onChoosePanel={(id) => {
                setPanelFor(id);
                void collection.loadImages([id]);
              }}
              onThumbError={collection.renewThumb}
            />
            {items.length > 0 && (
              <p className="text-xs text-slate-500">
                Bildene lagres privat med en gang og kan leses nå eller senere. Automatisk lesing starter bare når du trykker «Les». Et bilde som er lest før, gjenbrukes uten ny lesing.
              </p>
            )}
            {items.length > 1 && aiAvailable && items.some((i) => !readings[i.id] && !i.busy && !panelChoices[i.id]) && (
              <button
                type="button"
                onClick={() => void collection.readAll()}
                className="w-full min-h-[48px] rounded-lg border border-emerald-600 text-emerald-700 text-sm font-semibold hover:bg-emerald-50 transition"
              >
                Les alle uleste bilder ({items.filter((i) => !readings[i.id] && !panelChoices[i.id] && !i.busy).length})
              </button>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={observations.length === 0}
                onClick={() => setStep('review')}
                className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white font-semibold shadow-lg shadow-emerald-600/25 hover:bg-emerald-700 transition disabled:opacity-50 disabled:shadow-none"
              >
                <ListChecks className="w-5 h-5" />
                Kontroller resultatet
              </button>
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => {
                  if (!result) setEdited(createEmptyScorecard());
                  setStep('review');
                }}
                className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
              >
                <PenLine className="w-4 h-4" />
                {observations.length === 0 ? 'Registrer manuelt' : 'Rett manuelt'}
              </button>
            </div>
            {collection.importId && (
              <button type="button" onClick={() => setConfirmDiscard(true)} className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-sm text-slate-500 hover:text-red-700 transition">
                <Trash2 className="w-4 h-4" />
                Forkast bildene
              </button>
            )}
          </div>
        )}
      </div>

      {cropFor && imageFor(cropFor) && (
        <ScorecardCropDialog
          image={imageFor(cropFor)!}
          seriesName={classified?.series.find((s) => s.seriesId === cropFor)?.normalizedName ?? 'Serie'}
          initial={crops[cropFor] ?? null}
          suggestion={suggestions[cropFor] ?? null}
          onSave={(rect) => {
            setCropOverrides((o) => ({ ...o, [cropFor]: rect }));
            setCropFor(null);
          }}
          onRestore={() => {
            setCropOverrides((o) => {
              const next = { ...o };
              delete next[cropFor];
              return next;
            });
            setCropFor(null);
          }}
          onClose={() => setCropFor(null)}
        />
      )}

      {panelItem?.local && panelChoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Velg skytter">
          <div className="bg-white w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4">
            <ImportPanelPicker
              imageUrl={panelItem.local.url}
              imageWidth={panelItem.local.info.width}
              imageHeight={panelItem.local.info.height}
              panels={panelChoice.panels}
              onCancel={() => setPanelFor(null)}
              onChoose={(panel) => {
                setPanelFor(null);
                void collection.choosePanel(panelItem.id, panel);
              }}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDiscard}
        title="Forkaste bildene?"
        message="Bildene og lesingene i denne importen slettes. Ingenting er lagret i noen økt."
        confirmLabel="Forkast"
        cancelLabel="Avbryt"
        variant="warning"
        onConfirm={() => {
          setConfirmDiscard(false);
          void collection.discard().then(() => {
            setResolutions({});
            setCropOverrides({});
            setConfirmed(null);
            setEdited(null);
            setStep('collect');
          });
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </Layout>
  );
}
