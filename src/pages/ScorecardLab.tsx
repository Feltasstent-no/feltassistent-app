import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, FlaskConical, Image as ImageIcon, ListChecks, Plus, ScanLine } from 'lucide-react';
import { Layout } from '../components/Layout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ScorecardImagePanel } from '../components/scorecard-lab/ScorecardImagePanel';
import { ScorecardMetadataForm } from '../components/scorecard-lab/ScorecardMetadataForm';
import { ScorecardSeriesCard } from '../components/scorecard-lab/ScorecardSeriesCard';
import { ScorecardSeriesGrid } from '../components/scorecard-lab/ScorecardSeriesGrid';
import { ScorecardSeriesViewer } from '../components/scorecard-lab/ScorecardSeriesViewer';
import { ScorecardSourcePicker } from '../components/scorecard-lab/ScorecardSourcePicker';
import { ScorecardAnalysisStart } from '../components/scorecard-lab/ScorecardAnalysisStart';
import { ScorecardAnalysisHistory } from '../components/scorecard-lab/ScorecardAnalysisHistory';
import { ScorecardCropDialog } from '../components/scorecard-lab/ScorecardCropDialog';
import { ScorecardSummary } from '../components/scorecard-lab/ScorecardSummary';
import { ScorecardResultOrigin } from '../components/scorecard-lab/ScorecardResultOrigin';
import { ScorecardValidationPanel } from '../components/scorecard-lab/ScorecardValidationPanel';
import { ScorecardCollectionLab } from '../components/scorecard-lab/ScorecardCollectionLab';
import { useAuth } from '../contexts/AuthContext';
import { useAppBack } from '../lib/use-app-back';
import { resolveLabAccess } from '../lib/scorecard/access';
import { createEmptyScorecard } from '../lib/scorecard/factory';
import { addSeries, addShot, changedShotIds, removeSeries, removeShot, updateSeries, updateShot } from '../lib/scorecard/editing';
import { checkImageFile, inspectImageFile } from '../lib/scorecard/image-file';
import { stripImageMetadata } from '../lib/image-metadata';
import { SYNTHETIC_FIXTURES } from '../lib/scorecard/synthetic-fixtures';
import { validateScorecard } from '../lib/scorecard/validation';
import { boundImageOf, initialLabSession, labReducer, wouldDiscardEdits, type LabAction } from '../lib/scorecard/lab-session';
import { analyzeScorecardImage, getAiClientConfig } from '../lib/scorecard/ai-client';
import { classifyScorecard } from '../lib/scorecard/program';
import { getAllShooterClassSetups, type ShooterClassSetup } from '../lib/dfs-class-config';
import type { ScorecardAiUsage } from '../lib/scorecard/ai-contract';
import type { ScorecardResult } from '../lib/scorecard/types';
import type { ZoomMode } from '../lib/target-display';

type MobileView = 'image' | 'result';

export function ScorecardLab() {
  const { user, isAdmin, loading } = useAuth();
  const access = resolveLabAccess({ loading, hasUser: !!user, isAdmin });
  const goBack = useAppBack('/admin');

  const [session, dispatch] = useReducer(labReducer, initialLabSession);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [pending, setPending] = useState<LabAction | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>('image');
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState<{ errors: string[]; usage: ScorecardAiUsage | null } | null>(null);
  const aiInFlight = useRef(false);
  const currentImageSha = useRef<string | null>(null);
  const aiConfig = useMemo(() => getAiClientConfig(), []);
  const [cropSeriesId, setCropSeriesId] = useState<string | null>(null);
  const [viewerSeriesId, setViewerSeriesId] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewerSeriesId(null), []);
  const [zoom, setZoom] = useState<ZoomMode>('auto');
  const [dfsClasses, setDfsClasses] = useState<ShooterClassSetup[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAllShooterClassSetups()
      .then((list) => !cancelled && setDfsClasses(list))
      .catch(() => !cancelled && setDfsClasses([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const { image, result: loaded } = session;
  currentImageSha.current = image?.info.sha256 ?? null;

  useEffect(() => {
    if (!image) return;
    return () => URL.revokeObjectURL(image.url);
  }, [image]);

  const apply = useCallback((action: LabAction) => {
    dispatch(action);
    if (action.type !== 'edited') setAiError(null);
    if (action.type === 'image_uploaded') setMobileView('image');
    if (action.type === 'synthetic_loaded' || action.type === 'manual_started' || action.type === 'ai_loaded') {
      setMobileView('result');
    }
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

  const changed = useMemo(
    () => (loaded ? changedShotIds(loaded.original, loaded.current) : new Set<string>()),
    [loaded],
  );
  const validation = useMemo(() => (loaded ? validateScorecard(loaded.current) : null), [loaded]);
  const classified = useMemo(() => (loaded ? classifyScorecard(loaded.current, loaded.classification) : null), [loaded]);
  const boundImage = boundImageOf(session);

  const loadFixture = (key: string) => {
    const fixture = SYNTHETIC_FIXTURES.find((f) => f.key === key);
    if (fixture) request({ type: 'synthetic_loaded', key, result: fixture.build() });
  };

  const loadEmpty = () => request({ type: 'manual_started', result: createEmptyScorecard() });

  const runAi = async (model: string, promptVersion: string) => {
    if (!image || aiInFlight.current) return;
    const sha = image.info.sha256;
    aiInFlight.current = true;
    setAiRunning(true);
    setAiError(null);
    try {
      const res = await analyzeScorecardImage(image, model, promptVersion);
      if (currentImageSha.current !== sha) return;
      if (res.ok) {
        apply({
          type: 'ai_loaded',
          imageSha256: sha,
          result: res.result,
          usage: res.usage,
          promptVersion: res.promptVersion,
          readerWarnings: res.readerWarnings,
        });
      } else {
        setAiError({ errors: res.errors, usage: res.usage });
      }
    } finally {
      aiInFlight.current = false;
      setAiRunning(false);
    }
  };

  const edit = (update: (r: ScorecardResult) => ScorecardResult) => dispatch({ type: 'edited', update });

  if (access === 'loading') {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600" />
        </div>
      </Layout>
    );
  }

  if (access === 'denied') {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto text-center py-12">
          <AlertCircle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Ingen tilgang</h2>
          <p className="text-slate-600">Gravlapp-laben er kun tilgjengelig for administratorer.</p>
        </div>
      </Layout>
    );
  }

  const result = loaded?.current ?? null;
  const issuesFor = (seriesId: string) => validation?.issues.filter((i) => i.seriesId === seriesId) ?? [];

  return (
    <Layout>
      <div className="max-w-7xl pb-24 md:pb-8">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Admin
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-emerald-100 rounded-lg flex items-center justify-center">
              <ScanLine className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Gravlapp-lab</h1>
              <p className="text-slate-600">Kontroller avlesning av gravlapper fra Megalink og Kongsberg</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-full px-3 py-1.5">
            <FlaskConical className="w-3.5 h-3.5" />
            Testlaboratorium · ingenting lagres
          </span>
        </div>

        <ScorecardSourcePicker
          activeKey={loaded?.key ?? null}
          imageLoaded={!!image}
          onLoadFixture={loadFixture}
          onLoadEmpty={loadEmpty}
        />

        {loaded && (
          <div className="mt-4">
            <ScorecardResultOrigin result={loaded} />
          </div>
        )}

        <div className="lg:hidden mt-4 grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
          {([
            ['image', 'Gravlapp', ImageIcon],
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
            {image && (
              <ScorecardAnalysisStart
                key={image.info.sha256}
                info={image.info}
                ai={aiConfig}
                running={aiRunning}
                error={aiError}
                analysisCount={session.history.length}
                onStartManual={loadEmpty}
                onAnalyze={runAi}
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
            {!result || !validation || !classified || !loaded ? (
              <div className="bg-white rounded-xl border border-dashed border-slate-300 px-6 py-16 text-center">
                <ListChecks className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                <p className="font-semibold text-slate-900">
                  {image ? 'Gravlappen er ikke analysert ennå' : 'Ingen resultat lastet'}
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  {image
                    ? 'Start AI-avlesning eller registrer manuelt fra panelet over gravlappen.'
                    : 'Last opp en gravlapp, velg et syntetisk testsett eller start med et tomt skjema.'}
                </p>
              </div>
            ) : (
              <>
                <ScorecardAnalysisHistory
                  history={session.history}
                  activeKey={loaded.key}
                  onSelect={(key) => dispatch({ type: 'analysis_selected', key })}
                />

                <ScorecardSummary
                  result={result}
                  classified={classified}
                  classification={loaded.classification}
                  dfsClasses={dfsClasses}
                  onClassificationChange={(update) => dispatch({ type: 'classification_changed', update })}
                />

                <ScorecardSeriesGrid
                  series={result.series}
                  classified={classified}
                  image={boundImage}
                  crops={loaded.crops}
                  onEditCrop={setCropSeriesId}
                  onOpen={setViewerSeriesId}
                  zoom={zoom}
                  onZoomChange={setZoom}
                />

                <ScorecardValidationPanel
                  validation={validation}
                  reportedTotal={result.reportedTotal}
                  reportedInnerTens={result.reportedInnerTens}
                  onReportedChange={(patch) => edit((r) => ({ ...r, ...patch }))}
                />

                <ScorecardMetadataForm
                  vendor={result.vendor}
                  metadata={result.metadata}
                  onVendorChange={(vendor) => edit((r) => ({ ...r, vendor }))}
                  onChange={(patch) => edit((r) => ({ ...r, metadata: { ...r.metadata, ...patch } }))}
                />

                <h2 className="pt-2 text-sm font-semibold text-slate-900">Serier i detalj</h2>
                {result.series.map((s, i) => (
                  <ScorecardSeriesCard
                    key={`${loaded.key}-${s.id}`}
                    series={s}
                    calc={validation.series[i]}
                    issues={issuesFor(s.id)}
                    changedShotIds={changed}
                    classified={classified.series[i]}
                    override={loaded.classification.overrides[s.id] ?? {}}
                    onOverride={(update) =>
                      dispatch({
                        type: 'classification_changed',
                        update: (c) => ({ ...c, overrides: { ...c.overrides, [s.id]: update(c.overrides[s.id] ?? {}) } }),
                      })
                    }
                    image={boundImage}
                    crop={loaded.crops[s.id] ?? null}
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
              </>
            )}
          </div>
        </div>
        <ScorecardCollectionLab />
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
          onSave={(rect) => {
            dispatch({ type: 'crop_set', seriesId: cropSeriesId, rect });
            setCropSeriesId(null);
          }}
          onClose={() => setCropSeriesId(null)}
        />
      )}

      <ConfirmDialog
        open={pending !== null}
        title="Forkaste endringene?"
        message={
          pending?.type === 'image_uploaded' || pending?.type === 'image_cleared'
            ? 'Du har endret det gjeldende resultatet. Et nytt eller fjernet bilde nullstiller resultatet, og endringene lagres ikke.'
            : 'Du har endret det gjeldende resultatet. Endringene lagres ikke og forsvinner hvis du bytter kilde.'
        }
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
