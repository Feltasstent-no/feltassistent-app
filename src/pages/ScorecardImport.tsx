import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Image as ImageIcon, Images, ListChecks, Plus, ScanLine } from 'lucide-react';
import { Layout } from '../components/Layout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ScorecardImagePanel } from '../components/scorecard-lab/ScorecardImagePanel';
import { ScorecardMetadataForm } from '../components/scorecard-lab/ScorecardMetadataForm';
import { ScorecardSeriesCard } from '../components/scorecard-lab/ScorecardSeriesCard';
import { ScorecardSeriesGrid } from '../components/scorecard-lab/ScorecardSeriesGrid';
import { ScorecardSeriesViewer } from '../components/scorecard-lab/ScorecardSeriesViewer';
import { ScorecardCropDialog } from '../components/scorecard-lab/ScorecardCropDialog';
import { ScorecardSummary } from '../components/scorecard-lab/ScorecardSummary';
import { ScorecardValidationPanel } from '../components/scorecard-lab/ScorecardValidationPanel';
import { ReviewDetails } from '../components/scorecard-lab/ReviewDetails';
import { ImportReadStart, type ImportStatusCheck } from '../components/scorecard-import/ImportReadStart';
import { ImportSaveStep } from '../components/scorecard-import/ImportSaveStep';
import { ImportPanelPicker } from '../components/scorecard-import/ImportPanelPicker';
import { ImportCompletenessNote } from '../components/scorecard-import/ImportCompletenessNote';
import { ResultKindChoice } from '../components/scorecard-import/ResultKindChoice';
import { allowsRangeScoring, detectResultKind, effectiveResultKind, type ResultKind } from '../lib/scorecard/field-result';
import { useAuth } from '../contexts/AuthContext';
import { useActiveSetup } from '../contexts/ActiveSetupContext';
import { initialSaveDraft, weaponPreselection, type SaveDraft } from '../lib/scorecard/import-metadata';
import { useAppBack } from '../lib/use-app-back';
import { getUserWeapons } from '../lib/active-setup-service';
import { createEmptyScorecard } from '../lib/scorecard/factory';
import { addSeries, addShot, changedShotIds, removeSeries, removeShot, updateSeries, updateShot } from '../lib/scorecard/editing';
import { checkImageFile, inspectImageFile } from '../lib/scorecard/image-file';
import { stripImageMetadata } from '../lib/image-metadata';
import { missingDirectionCount, validateScorecard } from '../lib/scorecard/validation';
import { aiCropsFromResult, boundImageOf, initialLabSession, labReducer, wouldDiscardEdits, type LabAction } from '../lib/scorecard/lab-session';
import { analyzeForImport, fetchImportStatus, getAiClientConfig } from '../lib/scorecard/ai-client';
import {
  applySetupSuggestion,
  classifyScorecard,
  initialClassification,
  suggestionLabel,
  suggestSetups,
  unambiguousSuggestion,
} from '../lib/scorecard/program';
import { getAllShooterClassSetups, type ShooterClassSetup } from '../lib/dfs-class-config';
import { getProfileClass, type ProfileClass } from '../lib/scorecard/profile-class';
import { presetClassFor, type ClassPreset } from '../lib/scorecard/program-choice';
import type { ImportSessionType } from '../lib/scorecard/import-payload';
import type { ScorecardAiUsage } from '../lib/scorecard/ai-contract';
import type { ScorecardResult } from '../lib/scorecard/types';
import type { ZoomMode } from '../lib/target-display';
import type { Weapon } from '../types/database';

type MobileView = 'image' | 'result';

export function ScorecardImport() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialType: ImportSessionType = params.get('type') === 'range_match' ? 'range_match' : 'training';
  const goBack = useAppBack(initialType === 'range_match' ? '/match' : '/training');

  const [session, dispatch] = useReducer(labReducer, initialLabSession);
  const [step, setStep] = useState<'review' | 'save'>('review');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [pending, setPending] = useState<LabAction | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>('image');
  const [aiRunning, setAiRunning] = useState(false);
  const [aiErrors, setAiErrors] = useState<string[] | null>(null);
  const [panelChoice, setPanelChoice] = useState<{
    sha: string;
    panels: ScorecardResult[];
    usage: ScorecardAiUsage;
    promptVersion: string;
    readerWarnings: string[];
  } | null>(null);
  const aiInFlight = useRef(false);
  const currentImageSha = useRef<string | null>(null);
  const aiConfig = useMemo(() => getAiClientConfig(), []);
  const [server, setServer] = useState<ImportStatusCheck>({ state: 'loading' });
  const [cropSeriesId, setCropSeriesId] = useState<string | null>(null);
  const [viewerSeriesId, setViewerSeriesId] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewerSeriesId(null), []);
  const [zoom, setZoom] = useState<ZoomMode>('auto');
  const [dfsClasses, setDfsClasses] = useState<ShooterClassSetup[] | null>(null);
  const [profile, setProfile] = useState<ProfileClass | null>(null);
  const [weapons, setWeapons] = useState<Weapon[]>([]);
  const { activeSetup } = useActiveSetup();
  const weaponPick = useMemo(() => weaponPreselection(weapons, { activeWeaponId: activeSetup?.weapon_id }), [weapons, activeSetup]);
  const [draft, setDraft] = useState<SaveDraft | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAllShooterClassSetups()
      .then((list) => !cancelled && setDfsClasses(list))
      .catch(() => !cancelled && setDfsClasses([]));
    fetchImportStatus().then((r) => !cancelled && setServer(r.ok ? { state: 'done', status: r.status } : { state: 'failed', error: r.error }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) return setProfile({ classKey: null, name: null });
    let cancelled = false;
    getProfileClass(user.id)
      .then((p) => !cancelled && setProfile(p))
      .catch(() => !cancelled && setProfile({ classKey: null, name: null }));
    getUserWeapons(user.id)
      .then((list) => !cancelled && setWeapons(list))
      .catch(() => !cancelled && setWeapons([]));
    return () => {
      cancelled = true;
    };
  }, [user]);

  const { image, result: loaded } = session;
  currentImageSha.current = image?.info.sha256 ?? null;

  useEffect(() => {
    if (!image) return;
    return () => URL.revokeObjectURL(image.url);
  }, [image]);

  const apply = useCallback((action: LabAction) => {
    dispatch(action);
    if (action.type !== 'edited') setAiErrors(null);
    if (action.type === 'image_uploaded' || action.type === 'image_cleared' || action.type === 'manual_started') setPanelChoice(null);
    if (action.type === 'image_uploaded' || action.type === 'image_cleared') {
      setMobileView('image');
      setStep('review');
      setDraft(null);
    }
    if (action.type === 'manual_started' || action.type === 'ai_loaded') setMobileView('result');
  }, []);

  const request = (action: LabAction) => {
    if (wouldDiscardEdits(session, action)) setPending(action);
    else apply(action);
  };

  const handleSelectFile = async (picked: File) => {
    setImageError(null);
    const check = checkImageFile(picked);
    if (!check.ok) {
      setImageError(check.message);
      return;
    }
    setImageBusy(true);
    const file = await stripImageMetadata(picked);
    const url = URL.createObjectURL(file);
    try {
      const info = await inspectImageFile(file, url);
      request({ type: 'image_uploaded', image: { url, file, info } });
    } catch (e) {
      URL.revokeObjectURL(url);
      setImageError(e instanceof Error ? e.message : 'Bildet kunne ikke leses.');
    } finally {
      setImageBusy(false);
    }
  };

  const cancelPending = () => {
    if (pending?.type === 'image_uploaded') URL.revokeObjectURL(pending.image.url);
    setPending(null);
  };

  const changed = useMemo(() => (loaded ? changedShotIds(loaded.original, loaded.current) : new Set<string>()), [loaded]);
  const validation = useMemo(() => (loaded ? validateScorecard(loaded.current) : null), [loaded]);
  const classified = useMemo(() => (loaded ? classifyScorecard(loaded.current, loaded.classification) : null), [loaded]);

  const preselectedKeys = useRef(new Set<string>());
  const [setupNote, setSetupNote] = useState<{ key: string; tone: 'info' | 'amber'; text: string } | null>(null);
  const [classPreset, setClassPreset] = useState<(ClassPreset & { key: string }) | null>(null);
  // A preselection is never a confirmation; only «Bekreft program» sets this, per reading.
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null);
  const [kindChoice, setKindChoiceFor] = useState<{ key: string; kind: ResultKind } | null>(null);
  const programConfirmed = !!loaded && confirmedKey === loaded.key;
  useEffect(() => {
    if (!loaded || loaded.origin !== 'ai' || !dfsClasses || !profile || preselectedKeys.current.has(loaded.key)) return;
    preselectedKeys.current.add(loaded.key);
    if (loaded.classification !== initialClassification) return;
    const preset = presetClassFor(loaded.current, loaded.classification, { sessionClass: null, profileClass: profile.classKey, profileName: profile.name, classes: dfsClasses });
    if (preset) {
      dispatch({ type: 'classification_changed', update: (c) => ({ ...c, classKey: preset.classKey }) });
      setClassPreset({ ...preset, key: loaded.key });
    }
    const suggestions = suggestSetups(loaded.current, dfsClasses, preset?.origin === 'profile' ? preset.classKey : null);
    const pick = unambiguousSuggestion(suggestions);
    if (pick) {
      dispatch({ type: 'classification_changed', update: (c) => applySetupSuggestion(c, pick) });
      setSetupNote({ key: loaded.key, tone: 'info', text: `Forhåndsvalgt fra avlest resultat: ${suggestionLabel(pick)}. Ikke bekreftet – kontroller program og klasse og trykk «Bekreft program».` });
    } else if (suggestions.length > 0) {
      setSetupNote({
        key: loaded.key,
        tone: 'amber',
        text: suggestions.length > 1 ? 'Flere programmer kan passe det avleste resultatet. Velg program og klasse selv.' : 'Programforslaget er usikkert. Se forslaget og velg program og klasse selv.',
      });
    }
  }, [loaded, dfsClasses, profile]);
  const boundImage = boundImageOf(session);

  const startManual = () => request({ type: 'manual_started', result: createEmptyScorecard() });

  const runAi = async () => {
    if (!image || aiInFlight.current) return;
    const sha = image.info.sha256;
    aiInFlight.current = true;
    setAiRunning(true);
    setAiErrors(null);
    try {
      const res = await analyzeForImport(image);
      if (currentImageSha.current !== sha) return;
      if (res.ok) {
        if (res.panels.length > 1) {
          setPanelChoice({ sha, panels: res.panels, usage: res.usage, promptVersion: res.promptVersion, readerWarnings: res.readerWarnings });
          setMobileView('result');
          return;
        }
        apply({ type: 'ai_loaded', imageSha256: sha, result: res.result, usage: res.usage, promptVersion: res.promptVersion, readerWarnings: res.readerWarnings });
      } else {
        setAiErrors(res.errors);
      }
    } finally {
      aiInFlight.current = false;
      setAiRunning(false);
    }
  };

  const edit = (update: (r: ScorecardResult) => ScorecardResult) => dispatch({ type: 'edited', update });
  const result = loaded?.current ?? null;
  const detectedKind = result ? detectResultKind(result) : 'ukjent';
  const resultKind = effectiveResultKind(detectedKind, kindChoice && loaded && kindChoice.key === loaded.key ? kindChoice.kind : null);
  const rangeAllowed = allowsRangeScoring(resultKind);
  const setKindChoice = (kind: ResultKind) => loaded && setKindChoiceFor({ key: loaded.key, kind });
  const issuesFor = (seriesId: string) => validation?.issues.filter((i) => i.seriesId === seriesId) ?? [];
  const ready = !!(image && loaded && result && validation && classified && boundImage);

  return (
    <Layout>
      <div className="max-w-7xl pb-24 md:pb-8">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Tilbake
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center">
            <ScanLine className="w-6 h-6 text-emerald-600" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">AI-Resultatimport</h1>
            <p className="text-slate-600 text-sm">Importer resultater fra gravlapp, monitor eller livevisning.</p>
          </div>
        </div>

        <ol className="flex items-center gap-2 text-xs font-medium mb-6" aria-label="Steg">
          {(['Bilde', 'Kontroll', 'Lagre'] as const).map((label, i) => {
            const current = step === 'save' ? 2 : loaded ? 1 : 0;
            return (
              <li key={label} className="flex items-center gap-2">
                <span
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 transition ${
                    i === current ? 'bg-emerald-600 text-white' : i < current ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {i + 1}. {label}
                </span>
                {i < 2 && <span className="w-4 h-px bg-slate-300" />}
              </li>
            );
          })}
        </ol>

        {!image && step !== 'save' && (
          <button
            type="button"
            onClick={() => navigate(`/training/result-images?mode=new_session&type=${initialType}`)}
            className="mb-6 w-full sm:w-auto inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <Images className="w-4 h-4 text-emerald-600" />
            Har du flere bilder av samme resultat? Importer flere bilder samlet
          </button>
        )}

        {step === 'save' && ready && draft ? (
          <ImportSaveStep
            image={image!}
            lab={loaded!}
            classified={classified!}
            draft={draft}
            onDraftChange={setDraft}
            activeUnavailable={weaponPick.activeUnavailable}
            weapons={weapons}
            hasValidationErrors={validation!.status === 'errors'}
            programConfirmed={programConfirmed}
            classes={dfsClasses ?? []}
            onBack={() => setStep('review')}
            onDone={(id) => navigate(`/training/session/${id}/summary`, { replace: true })}
          />
        ) : (
          <>
            <div className="lg:hidden grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
              {([
                ['image', 'Bilde', ImageIcon],
                ['result', 'Resultat', ListChecks],
              ] as const).map(([view, label, Icon]) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setMobileView(view)}
                  className={`flex items-center justify-center gap-2 py-2 rounded-md text-sm font-medium transition ${
                    mobileView === view ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-6 items-start">
              <div className={`${mobileView === 'image' ? 'block' : 'hidden'} lg:block lg:sticky lg:top-20 space-y-4`}>
                {image && !loaded && !panelChoice && (
                  <ImportReadStart
                    key={image.info.sha256}
                    info={image.info}
                    aiAllowedInApp={aiConfig.enabled}
                    server={server}
                    running={aiRunning}
                    errors={aiErrors}
                    onAnalyze={runAi}
                    onStartManual={startManual}
                  />
                )}
                <ScorecardImagePanel
                  image={image}
                  busy={imageBusy}
                  error={imageError}
                  onSelectFile={handleSelectFile}
                  onClear={() => {
                    setImageError(null);
                    request({ type: 'image_cleared' });
                  }}
                />
              </div>

              <div className={`${mobileView === 'result' ? 'block' : 'hidden'} lg:block space-y-4`}>
                {panelChoice && image && panelChoice.sha === image.info.sha256 && !loaded ? (
                  <ImportPanelPicker
                    imageUrl={image.url}
                    imageWidth={image.info.width}
                    imageHeight={image.info.height}
                    panels={panelChoice.panels}
                    onCancel={() => setPanelChoice(null)}
                    onChoose={(panel) => {
                      const c = panelChoice;
                      setPanelChoice(null);
                      apply({ type: 'ai_loaded', imageSha256: c.sha, result: panel, usage: c.usage, promptVersion: c.promptVersion, readerWarnings: c.readerWarnings });
                    }}
                  />
                ) : !ready ? (
                  <div className="bg-white rounded-xl border border-dashed border-slate-300 px-6 py-16 text-center">
                    <ListChecks className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                    <p className="font-semibold text-slate-900">{image ? 'Resultatet er ikke lest ennå' : 'Start med et resultatbilde'}</p>
                    <p className="text-sm text-slate-500 mt-1">
                      {image ? 'Les bildet automatisk eller registrer verdiene manuelt.' : 'Gravlapp, monitor eller livevisning. Originalbildet lagres privat sammen med økten.'}
                    </p>
                  </div>
                ) : (
                  <>
                    {setupNote && setupNote.key === loaded!.key && !programConfirmed && (
                      <p
                        role="status"
                        className={`rounded-lg border px-3 py-2 text-sm ${setupNote.tone === 'info' ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
                      >
                        {setupNote.text}
                      </p>
                    )}
                    <ResultKindChoice detected={detectedKind} value={resultKind} onChange={setKindChoice} />
                    <ImportCompletenessNote
                      result={result!}
                      validation={validation!}
                      onSourceChange={(sourceDetection) => edit((r) => ({ ...r, sourceDetection }))}
                    />
                    <ScorecardSummary
                      result={result!}
                      classified={classified!}
                      classification={loaded!.classification}
                      dfsClasses={dfsClasses}
                      onClassificationChange={(update) => dispatch({ type: 'classification_changed', update })}
                      programConfirmed={programConfirmed}
                      onProgramConfirmedChange={(c) => setConfirmedKey(c ? loaded!.key : null)}
                      classPreset={classPreset?.key === loaded!.key ? classPreset : null}
                    />
                    <ScorecardSeriesGrid
                      series={result!.series}
                      classified={classified!}
                      image={boundImage}
                      crops={loaded!.crops}
                      onEditCrop={setCropSeriesId}
                      onOpen={setViewerSeriesId}
                      zoom={zoom}
                      onZoomChange={setZoom}
                      programConfirmed={programConfirmed}
                    />
                    <ScorecardValidationPanel
                      validation={validation!}
                      reportedTotal={result!.reportedTotal}
                      reportedInnerTens={result!.reportedInnerTens}
                      onReportedChange={(patch) => edit((r) => ({ ...r, ...patch }))}
                      missingDirections={missingDirectionCount(result!)}
                    />
                    <ScorecardMetadataForm
                      title="Flere opplysninger"
                      defaultOpen={false}
                      vendor={result!.vendor}
                      metadata={result!.metadata}
                      onVendorChange={(vendor) => edit((r) => ({ ...r, vendor }))}
                      onChange={(patch) => edit((r) => ({ ...r, metadata: { ...r.metadata, ...patch } }))}
                    />

                    <h2 className="pt-2 text-sm font-semibold text-slate-900">Serier og skudd</h2>
                    {result!.series.map((s, i) => (
                      <ScorecardSeriesCard
                        key={`${loaded!.key}-${s.id}`}
                        series={s}
                        calc={validation!.series[i]}
                        issues={issuesFor(s.id)}
                        changedShotIds={changed}
                        classified={classified!.series[i]}
                        override={loaded!.classification.overrides[s.id] ?? {}}
                        onOverride={(update) =>
                          dispatch({
                            type: 'classification_changed',
                            update: (c) => ({ ...c, overrides: { ...c.overrides, [s.id]: update(c.overrides[s.id] ?? {}) } }),
                          })
                        }
                        image={boundImage}
                        crop={loaded!.crops[s.id] ?? null}
                        onEditCrop={() => setCropSeriesId(s.id)}
                        onSeriesChange={(patch) => edit((r) => updateSeries(r, s.id, patch))}
                        onShotChange={(shotId, patch) => edit((r) => updateShot(r, s.id, shotId, patch))}
                        onAddShot={() => edit((r) => addShot(r, s.id))}
                        onRemoveShot={(shotId) => edit((r) => removeShot(r, s.id, shotId))}
                        onRemoveSeries={() => edit((r) => removeSeries(r, s.id))}
                      />
                    ))}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => edit((r) => addSeries(r, 'counting'))}
                        className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
                      >
                        <Plus className="w-4 h-4" />
                        Tellende serie
                      </button>
                      <button
                        type="button"
                        onClick={() => edit((r) => addSeries(r, 'sighter'))}
                        className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
                      >
                        <Plus className="w-4 h-4" />
                        Prøveskudd
                      </button>
                    </div>

                    <ReviewDetails result={result!} classified={classified!} classification={loaded!.classification} dfsClasses={dfsClasses} />

                    <div className="sticky bottom-20 md:bottom-4 z-10 pt-2">
                      <button
                        type="button"
                        disabled={!rangeAllowed}
                        onClick={() => {
                          setDraft((d) => d ?? initialSaveDraft(result!, initialType, weaponPick));
                          setStep('save');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white font-semibold py-3.5 shadow-lg shadow-emerald-600/25 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-50 disabled:shadow-none"
                      >
                        {rangeAllowed ? 'Gå videre til lagring' : 'Kan ikke lagres som banestevne'}
                        {rangeAllowed && <ArrowRight className="w-5 h-5" />}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {viewerSeriesId && result && classified && loaded && (
        <ScorecardSeriesViewer
          key={loaded.key}
          series={result.series}
          classified={classified}
          image={boundImage}
          crops={loaded.crops}
          initialSeriesId={viewerSeriesId}
          suspended={cropSeriesId !== null}
          onEditCrop={setCropSeriesId}
          initialZoom={zoom}
          onZoomChange={setZoom}
          onClose={closeViewer}
        />
      )}

      {cropSeriesId && image && loaded && (
        <ScorecardCropDialog
          image={image}
          seriesName={classified?.series.find((s) => s.seriesId === cropSeriesId)?.normalizedName ?? 'Serie'}
          initial={loaded.crops[cropSeriesId] ?? null}
          suggestion={aiCropsFromResult(loaded.original)[cropSeriesId] ?? null}
          onSave={(rect) => {
            dispatch({ type: 'crop_set', seriesId: cropSeriesId, rect });
            setCropSeriesId(null);
          }}
          onRestore={() => {
            dispatch({ type: 'crop_restore', seriesId: cropSeriesId });
            setCropSeriesId(null);
          }}
          onClose={() => setCropSeriesId(null)}
        />
      )}

      <ConfirmDialog
        open={pending !== null}
        title="Forkaste endringene?"
        message="Du har endret resultatet. Et nytt eller fjernet bilde nullstiller resultatet, og endringene lagres ikke."
        confirmLabel="Fortsett"
        cancelLabel="Avbryt"
        variant="warning"
        onConfirm={() => {
          if (pending) apply(pending);
          setPending(null);
        }}
        onCancel={cancelPending}
      />
    </Layout>
  );
}
