import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { useAuth } from '../contexts/AuthContext';
import {
  getTrainingSession,
  getTrainingSeries,
  getSeriesImages,
  deleteTrainingSession,
  updateTrainingSessionMetadata,
} from '../lib/training-session-service';
import { TrainingSeriesCard } from '../components/training/TrainingSeriesCard';
import { useSessionImport } from '../components/scorecard-import/useSessionImport';
import { SessionImportResult } from '../components/scorecard-import/SessionImportResult';
import { SessionImportTargets } from '../components/scorecard-import/SessionImportTargets';
import { SessionSourceImages } from '../components/scorecard-import/SessionSourceImages';
import { ResultImageEntry } from '../components/scorecard-import/ResultImageEntry';
import { SessionImportTechnical } from '../components/scorecard-import/SessionImportTechnical';
import { EditSessionModal } from '../components/training/EditSessionModal';
import { FieldFigureSvg } from '../components/FieldFigureSvg';
import { supabase } from '../lib/supabase';
import { sessionTotals } from '../lib/session-totals';
import { consolidatedMain, programNameMap, sessionTypeDisplay } from '../lib/scorecard/history-sources';
import {
  ArrowLeft, TrendingUp, Trophy, Pencil, Trash2, MapPin, Calendar, Cloud, ChevronDown,
} from 'lucide-react';
import type { TrainingSession, TrainingSeries, TrainingSeriesImage, Discipline } from '../types/database';

const LESJA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect x="0" y="0" width="300" height="300" fill="white"/><circle cx="150" cy="150" r="140" fill="black"/><circle cx="150" cy="150" r="100" fill="none" stroke="white" stroke-width="2"/><circle cx="150" cy="150" r="60" fill="none" stroke="white" stroke-width="2"/><circle cx="150" cy="150" r="20" fill="white"/></svg>`;

export function TrainingSessionSummary() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [session, setSession] = useState<TrainingSession | null>(null);
  const [seriesList, setSeriesList] = useState<TrainingSeries[]>([]);
  const [seriesImages, setSeriesImages] = useState<Record<string, TrainingSeriesImage[]>>({});
  const [discipline, setDiscipline] = useState<Discipline | null>(null);
  const [loading, setLoading] = useState(true);
  const [showEditMeta, setShowEditMeta] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showNotesEdit, setShowNotesEdit] = useState(false);
  const [sessionNotes, setSessionNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [showSeriesEdit, setShowSeriesEdit] = useState(false);
  const imported = useSessionImport(id ?? '', seriesList.map((s) => s.id));

  const fetchData = useCallback(async () => {
    if (!id) return;
    const [sess, series] = await Promise.all([
      getTrainingSession(id),
      getTrainingSeries(id),
    ]);
    setSession(sess);
    setSeriesList(series);
    setSessionNotes(sess?.notes || '');

    if (sess?.discipline_id) {
      const { data } = await supabase.from('disciplines').select('*').eq('id', sess.discipline_id).maybeSingle();
      if (data) setDiscipline(data);
    }

    const imgMap: Record<string, TrainingSeriesImage[]> = {};
    await Promise.all(
      series.map(async (s) => {
        const imgs = await getSeriesImages(s.id);
        imgMap[s.id] = imgs;
      })
    );
    setSeriesImages(imgMap);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleDelete = async () => {
    if (!id) return;
    await deleteTrainingSession(id);
    navigate(session?.session_type === 'range_match' ? '/match/history' : '/training', { replace: true });
  };

  const handleSaveNotes = async () => {
    if (!session || !user || savingNotes) return;
    setSavingNotes(true);
    await updateTrainingSessionMetadata({
      sessionId: session.id,
      notes: sessionNotes || null,
    });

    const trimmed = sessionNotes.trim();
    const sourceType = session.session_type === 'range_match' ? 'bane' : 'trening';

    if (trimmed) {
      const { data: existing } = await supabase
        .from('focus_points')
        .select('id, text')
        .eq('user_id', user.id)
        .eq('source_id', session.id)
        .eq('source_type', sourceType)
        .maybeSingle();

      if (existing) {
        if (existing.text !== trimmed) {
          await supabase
            .from('focus_points')
            .update({ text: trimmed })
            .eq('id', existing.id);
        }
      } else {
        const { error: fpError } = await supabase
          .from('focus_points')
          .insert({
            user_id: user.id,
            text: trimmed,
            source_type: sourceType,
            source_name: session.title || '',
            source_id: session.id,
          });
        if (fpError) {
          console.error('[FocusPoint] Insert failed:', fpError.message, fpError.details, fpError.code);
        }
      }
    } else {
      await supabase
        .from('focus_points')
        .delete()
        .eq('user_id', user.id)
        .eq('source_id', session.id)
        .eq('source_type', sourceType);
    }

    setSession({ ...session, notes: sessionNotes || null });
    setSavingNotes(false);
    setShowNotesEdit(false);
  };

  if (loading || imported.loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600" />
        </div>
      </Layout>
    );
  }

  if (!session) {
    return (
      <Layout>
        <div className="text-center py-12">
          <p className="text-slate-600">Ikke funnet</p>
        </div>
      </Layout>
    );
  }

  const isCompleted = session.status === 'completed';
  const liveTotals = sessionTotals(seriesList, session.session_type === 'range_match');
  const totalShots = isCompleted && session.total_shots > 0 ? session.total_shots : liveTotals.totalShots;
  const totalScore = isCompleted && session.total_score > 0 ? session.total_score : liveTotals.totalScore;
  const totalInner = isCompleted && session.total_inner_hits > 0 ? session.total_inner_hits : liveTotals.totalInnerHits;
  const totalHits = seriesList.reduce((sum, s) => sum + (s.hits || 0), 0);
  const maxScoreFromSession = isCompleted && session.max_score_possible ? session.max_score_possible : null;
  const importRecord = imported.record;
  const importView = importRecord ? imported.view : null;
  const isRangeMatch = session.session_type === 'range_match';
  const supplemented = imported.sources.imports.length > (importRecord ? 1 : 0);
  const importedMainScore = seriesList.filter((s) => s.series_role === 'program' || s.series_role === 'omgang').reduce((sum, s) => sum + (s.score || 0), 0);
  // Supplements add series on purpose, so they are not reported as later changes to the first import.
  const changedAfterImport = !supplemented && !!importView?.main && importedMainScore !== importView.main.sum;
  const fromCollection = imported.sources.imports.find((i) => i.id === importRecord?.id)?.import_kind === 'collection';
  const percentage = isRangeMatch && isCompleted && session.score_percentage != null ? Number(session.score_percentage) : null;
  const typeDisplay = sessionTypeDisplay(session.title, isRangeMatch);
  const metaLine = importView
    ? [importView.classLabel, importView.distanceM !== null ? `${importView.distanceM} m` : null, typeDisplay.metaWord].filter(Boolean).join(' · ')
    : null;

  const seriesCards = seriesList.map((s) => (
    <TrainingSeriesCard
      key={s.id}
      series={s}
      images={seriesImages[s.id] || []}
      userId={user!.id}
      readOnly={false}
      hideTimer
      isRangeMatch={isRangeMatch}
      sourceType={isRangeMatch ? 'bane' : 'trening'}
      sourceName={session.title}
      sourceId={session.id}
      onUpdated={fetchData}
      onDeleted={fetchData}
    />
  ));

  return (
    <Layout>
      <div className={`${importView ? 'max-w-lg md:max-w-2xl' : 'max-w-lg'} mx-auto pb-20 md:pb-8`}>
        <button
          onClick={() => navigate(session.session_type === 'range_match' ? '/match/history' : '/training')}
          className="flex items-center gap-2 text-slate-600 hover:text-slate-900 mb-6 transition"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>{session.session_type === 'range_match' ? 'Tilbake til historikk' : 'Tilbake til treningsoversikt'}</span>
        </button>

        <div className="text-center mb-6">
          {session.session_type === 'range_match' ? (
            <div className="w-14 h-14 rounded-full overflow-hidden border border-slate-200 mx-auto mb-3">
              <FieldFigureSvg svgContent={LESJA_SVG} size="sm" className="w-14 h-14" />
            </div>
          ) : (
            <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 bg-emerald-100">
              <TrendingUp className="w-7 h-7 text-emerald-600" />
            </div>
          )}
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-900">{session.title}</h1>
            {typeDisplay.badge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
                <Trophy className="w-3 h-3" />
                Banestevne
              </span>
            )}
            <button
              onClick={() => setShowEditMeta(true)}
              className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-2 text-sm text-slate-500">
            <span className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {new Date(session.session_date).toLocaleDateString('nb-NO', {
                weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
              })}
            </span>
            {session.location && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {session.location}
              </span>
            )}
          </div>
          {metaLine && <p className="mt-1 text-sm font-medium text-slate-700">{metaLine}</p>}
          {discipline && (
            <span className="inline-flex items-center px-3 py-1 mt-2 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
              {discipline.name}
            </span>
          )}
        </div>

        {imported.error && (
          <p className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{imported.error}</p>
        )}

        {importRecord && importView ? (
          <>
            <SessionImportResult
              view={importView}
              percentage={percentage}
              changedAfterImport={changedAfterImport}
              consolidated={supplemented ? consolidatedMain(session) : null}
            />
            <SessionImportTargets view={importView} original={imported.original} sourceImages={imported.sourceImages} series={seriesList} shots={imported.shots} fromCollection={fromCollection} />
          </>
        ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">Sammendrag</h2>
          {session.session_type === 'range_match' ? (() => {
            const maxScore = maxScoreFromSession || totalShots * 10;
            const pct = isCompleted && session.score_percentage != null
              ? Number(session.score_percentage)
              : (maxScore > 0 ? (totalScore / maxScore) * 100 : null);
            return (
              <div className="space-y-3">
                {pct !== null && (
                  <div className="text-center">
                    <p className="text-3xl font-bold text-emerald-600">
                      {pct.toFixed(1).replace('.', ',')} %
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-xl font-bold text-slate-900">{totalScore}/{maxScore}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Poeng</p>
                  </div>
                  <div>
                    <p className="text-xl font-bold text-slate-900">{totalInner || '—'}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Inner</p>
                  </div>
                  <div>
                    <p className="text-xl font-bold text-slate-900">{totalShots}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Skudd</p>
                  </div>
                </div>
              </div>
            );
          })() : (
            <div className="grid grid-cols-4 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold text-emerald-600">{totalScore || '—'}</p>
                <p className="text-xs text-slate-500 mt-0.5">Poeng</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{totalInner || '—'}</p>
                <p className="text-xs text-slate-500 mt-0.5">Inner</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{totalHits || '—'}</p>
                <p className="text-xs text-slate-500 mt-0.5">Treff</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{totalShots}</p>
                <p className="text-xs text-slate-500 mt-0.5">Skudd</p>
              </div>
            </div>
          )}
        </div>
        )}

        <SessionSourceImages sources={imported.sources} series={seriesList} shots={imported.shots} programNames={programNameMap(importView?.targets?.classified)} />

        {isCompleted && id && <ResultImageEntry sessionId={id} mode="supplement_saved" />}

        {importView ? (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setShowSeriesEdit((v) => !v)}
              aria-expanded={showSeriesEdit}
              className="w-full min-h-[48px] flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-slate-400" />
                Rediger eller slett serier ({seriesList.length})
              </span>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showSeriesEdit ? 'rotate-180' : ''}`} />
            </button>
            {showSeriesEdit && <div className="space-y-3 mt-3">{seriesCards}</div>}
          </div>
        ) : (
          <div className="mb-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide">
                Serier ({seriesList.length})
              </h2>
            </div>
            <div className="space-y-3">{seriesCards}</div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide">
              Fokusområder
            </h2>
            {!showNotesEdit && (
              <button
                onClick={() => setShowNotesEdit(true)}
                className="text-sm text-emerald-600 hover:text-emerald-700 font-medium"
              >
                {session.notes ? 'Rediger' : 'Legg til'}
              </button>
            )}
          </div>
          {showNotesEdit ? (
            <div className="space-y-2">
              <textarea
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                rows={4}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-none"
                placeholder="Hva fungerte bra? Hva kan forbedres?"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={handleSaveNotes}
                  disabled={savingNotes}
                  className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition"
                >
                  {savingNotes ? 'Lagrer...' : 'Lagre'}
                </button>
                <button
                  onClick={() => { setShowNotesEdit(false); setSessionNotes(session.notes || ''); }}
                  className="px-4 py-2 bg-slate-100 text-slate-600 text-sm font-semibold rounded-lg transition"
                >
                  Avbryt
                </button>
              </div>
            </div>
          ) : session.notes ? (
            <p className="text-sm text-slate-700 whitespace-pre-wrap">{session.notes}</p>
          ) : (
            <p className="text-sm text-slate-400 italic">Ingen notater enda</p>
          )}
        </div>

        {(session.weather || session.wind_notes) && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6">
            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">Forhold</h2>
            <div className="flex flex-wrap gap-4 text-sm">
              {session.weather && (
                <div className="flex items-center gap-1.5 text-slate-700">
                  <Cloud className="w-4 h-4 text-slate-400" />
                  {session.weather}
                </div>
              )}
              {session.wind_notes && (
                <div className="text-slate-700">{session.wind_notes}</div>
              )}
            </div>
          </div>
        )}

        {importRecord && importView && <SessionImportTechnical record={importRecord} view={importView} shots={imported.shots} series={seriesList} />}

        <div className="flex justify-center">
          {!showDeleteConfirm ? (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="flex items-center gap-2 px-4 py-2 text-sm text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
            >
              <Trash2 className="w-4 h-4" />
              {session.session_type === 'range_match' ? 'Slett stevne' : 'Slett økt'}
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={handleDelete}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white text-sm font-semibold rounded-lg transition"
              >
                Bekreft sletting
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 bg-slate-100 text-slate-600 text-sm font-semibold rounded-lg transition"
              >
                Avbryt
              </button>
            </div>
          )}
        </div>

        {showEditMeta && session && (
          <EditSessionModal
            session={session}
            onSaved={(updated) => {
              setSession(updated);
              setSessionNotes(updated.notes || '');
            }}
            onClose={() => setShowEditMeta(false)}
          />
        )}
      </div>
    </Layout>
  );
}
