import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { useAuth } from '../contexts/AuthContext';
import { useActiveSetup } from '../contexts/ActiveSetupContext';
import { supabase } from '../lib/supabase';
import { createTrainingSession } from '../lib/training-session-service';
import { isScorecardImportEnabled } from '../lib/scorecard/import-service';
import { getLastShooterClassCode, setLastShooterClassCode, getLastTrainingLocation, setLastTrainingLocation } from '../lib/user-preferences';
import { ArrowLeft, Play, Trophy, Info, ScanLine, ChevronRight } from 'lucide-react';
import type { Discipline, ShooterClass } from '../types/database';

export function TrainingSessionCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isRangeMatch = searchParams.get('mode') === 'range_match';
  const { user } = useAuth();
  const { activeSetup } = useActiveSetup();
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [shooterClasses, setShooterClasses] = useState<ShooterClass[]>([]);
  const [saving, setSaving] = useState(false);
  const [showSightTip, setShowSightTip] = useState(false);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [importEnabled, setImportEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    isScorecardImportEnabled().then((on) => !cancelled && setImportEnabled(on)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const [title, setTitle] = useState('');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().split('T')[0]);
  const [disciplineId, setDisciplineId] = useState('');
  const [selectedDistance, setSelectedDistance] = useState('');
  const [classCode, setClassCode] = useState('');
  const [location, setLocation] = useState('');
  const [weather, setWeather] = useState('');
  const [windNotes, setWindNotes] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0 });
    const savedClass = getLastShooterClassCode();
    const savedLocation = getLastTrainingLocation();
    if (savedClass) setClassCode(savedClass);
    if (savedLocation) setLocation(savedLocation);
  }, []);

  useEffect(() => {
    fetchLookups();
  }, []);

  const fetchLookups = async () => {
    const [disciplinesRes, classesRes] = await Promise.all([
      supabase.from('disciplines').select('*').eq('is_active', true),
      supabase.from('shooter_classes').select('*').eq('is_active', true).order('sort_order'),
    ]);
    if (disciplinesRes.data) setDisciplines(disciplinesRes.data);
    if (classesRes.data) setShooterClasses(classesRes.data);
  };

  const handleStart = async () => {
    if (!user || saving) return;
    setSaving(true);

    const defaultTitle = isRangeMatch
      ? `Banestevne ${new Date(sessionDate).toLocaleDateString('nb-NO')}`
      : `Trening ${new Date(sessionDate).toLocaleDateString('nb-NO')}`;
    const sessionTitle = title.trim() || defaultTitle;

    if (classCode) setLastShooterClassCode(classCode);
    if (location) setLastTrainingLocation(location);

    const { data, error } = await createTrainingSession({
      userId: user.id,
      title: sessionTitle,
      sessionDate,
      disciplineId: isRangeMatch ? null : (disciplineId || null),
      location: location || null,
      weaponId: activeSetup?.weapon_id || null,
      barrelId: activeSetup?.barrel_id || null,
      classCode: classCode || null,
      weather: weather || null,
      windNotes: windNotes || null,
      sessionType: isRangeMatch ? 'range_match' : 'training',
    });

    if (error) {
      console.error('Failed to create training session:', error);
      setSaving(false);
      return;
    }

    if (data) {
      if (isRangeMatch) {
        setPendingSessionId(data.id);
        setShowSightTip(true);
      } else {
        navigate(`/training/session/${data.id}`, { replace: true });
      }
    }
  };

  return (
    <Layout>
      <div className="max-w-lg mx-auto pb-20 md:pb-8">
        <button
          onClick={() => navigate(isRangeMatch ? '/match' : '/training')}
          className="flex items-center gap-2 text-slate-600 hover:text-slate-900 mb-6 transition"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Tilbake</span>
        </button>

        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-2xl font-bold text-slate-900">
            {isRangeMatch ? 'Nytt banestevne' : 'Ny treningsøkt'}
          </h1>
          {isRangeMatch && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
              <Trophy className="w-3 h-3" />
              Banestevne
            </span>
          )}
        </div>
        <p className="text-slate-500 text-sm mb-6">
          {isRangeMatch
            ? 'Baneskyting: registrer serier med skudd, tid og resultat'
            : 'Start en aktiv økt og legg til serier underveis'}
        </p>

        {importEnabled && (
          <button
            type="button"
            onClick={() => navigate(`/training/import?type=${isRangeMatch ? 'range_match' : 'training'}`)}
            className="w-full mb-6 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-emerald-600 transition group"
          >
            <ScanLine className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-slate-900">Har du allerede skutt? AI-Resultatimport</span>
              <span className="block text-xs text-slate-600">Importer resultater fra gravlapp, monitor eller livevisning.</span>
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition" />
          </button>
        )}

        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Tittel</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                placeholder={isRangeMatch ? 'F.eks. Banestevne Ikornnes' : 'F.eks. sted / type'}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Dato</label>
                <input
                  type="date"
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900 appearance-none"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Sted</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                  placeholder="Skytebane"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {isRangeMatch ? (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Avstand</label>
                  <select
                    value={selectedDistance}
                    onChange={(e) => setSelectedDistance(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                  >
                    <option value="">Velg</option>
                    <option value="15">15m</option>
                    <option value="50">50m</option>
                    <option value="100">100m</option>
                    <option value="200">200m</option>
                    <option value="300">300m</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Disiplin</label>
                  <select
                    value={disciplineId}
                    onChange={(e) => setDisciplineId(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                  >
                    <option value="">Velg</option>
                    {disciplines.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Klasse</label>
                <select
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                >
                  <option value="">Velg</option>
                  {shooterClasses.map((sc) => (
                    <option key={sc.id} value={sc.code}>{sc.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Forhold</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Vær</label>
                <input
                  type="text"
                  value={weather}
                  onChange={(e) => setWeather(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                  placeholder="Sol, 18C"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Vind</label>
                <input
                  type="text"
                  value={windNotes}
                  onChange={(e) => setWindNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition text-slate-900"
                  placeholder="Svak fra V"
                />
              </div>
            </div>
          </div>

          <button
            onClick={handleStart}
            disabled={saving}
            className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-lg font-bold rounded-xl transition shadow-lg flex items-center justify-center gap-3"
          >
            <Play className="w-6 h-6" />
            {saving ? 'Oppretter...' : isRangeMatch ? 'Start banestevne' : 'Start treningsøkt'}
          </button>
        </div>
      </div>

      {showSightTip && pendingSessionId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center flex-shrink-0">
                <Info className="w-5 h-5 text-emerald-700" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 mb-1">Tips</h2>
                <p className="text-slate-700 text-sm leading-relaxed">
                  Still siktet etter avstand (100 / 200 / 300m) før start.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                const distParam = selectedDistance ? `?defaultDistance=${parseInt(selectedDistance)}` : '';
                navigate(`/match/range/${pendingSessionId}/setup${distParam}`, { replace: true });
              }}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
}
