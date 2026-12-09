import { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowLeft, CalendarClock, FlaskConical, Loader2, Search, ShieldCheck, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { Layout } from '../components/Layout';
import { BetaSyncBanner } from '../components/stevneportal/beta/BetaSyncBanner';
import { BetaRegistrations } from '../components/stevneportal/beta/BetaRegistrations';
import { BetaEventFinder } from '../components/stevneportal/beta/BetaEventFinder';
import { BetaPreferences, DEFAULT_PREFERENCES, type DfsPreferences } from '../components/stevneportal/beta/BetaPreferences';
import { BetaActivation } from '../components/stevneportal/beta/BetaActivation';
import { supabase } from '../lib/supabase';
import { useAppBack } from '../lib/use-app-back';
import { useDfsBeta } from '../lib/dfs/use-dfs-beta';
import { describeSyncState, parseMyStatus, type DfsMyStatus } from '../lib/dfs/beta-service';

type Tab = 'registrations' | 'events' | 'preferences';

const TABS: { id: Tab; label: string; short: string; icon: LucideIcon }[] = [
  { id: 'registrations', label: 'Mine påmeldinger', short: 'Påmeldinger', icon: CalendarClock },
  { id: 'events', label: 'Finn stevner', short: 'Finn stevner', icon: Search },
  { id: 'preferences', label: 'Preferanser', short: 'Preferanser', icon: SlidersHorizontal },
];

export function DfsBeta() {
  const goBack = useAppBack('/stevneportal');
  const { beta, loading } = useDfsBeta();
  const [tab, setTab] = useState<Tab>('registrations');
  const [status, setStatus] = useState<{ value: DfsMyStatus | null; failed: boolean } | null>(null);
  const [prefs, setPrefs] = useState<DfsPreferences>(DEFAULT_PREFERENCES);
  /** null while loading or unreadable; false = the user has never saved their own choice. */
  const [prefsSaved, setPrefsSaved] = useState<boolean | null>(null);

  const loadStatus = useCallback(async () => {
    const { data, error } = await supabase.rpc('dfs_my_status');
    const value = error ? null : parseMyStatus(data);
    setStatus({ value, failed: !!error || !value });
  }, []);

  useEffect(() => {
    if (!beta) return;
    loadStatus();
    supabase
      .from('dfs_user_preferences')
      .select('samlag_ids,organizer_filter,auto_sync,show_next_event')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return;
        setPrefsSaved(!!data);
        if (data) setPrefs({ ...DEFAULT_PREFERENCES, ...(data as Partial<DfsPreferences>) });
      });
  }, [beta, loadStatus]);

  const savePrefs = (p: DfsPreferences) => {
    setPrefs(p);
    setPrefsSaved(true);
  };

  // Calm states sit above Personvern; warnings and errors stay at the top where they cannot be missed.
  const syncBanner = status ? <BetaSyncBanner status={status.value} failed={status.failed} /> : null;
  const syncNeedsAttention = !!status && (status.failed || !status.value || ['warning', 'error'].includes(describeSyncState(status.value, new Date()).tone));

  return (
    <Layout>
      <div className="max-w-2xl mx-auto min-w-0 pb-24 md:pb-8">
        <button type="button" onClick={goBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4 transition">
          <ArrowLeft className="w-4 h-4" /> Tilbake
        </button>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-12 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Laster …
          </div>
        ) : !beta ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <p className="font-semibold text-slate-900">Denne siden er ikke tilgjengelig</p>
            <p className="text-sm text-slate-600 mt-1">Automatisk stevneintegrasjon er under utprøving for et lite antall brukere.</p>
            <RouterLink to="/stevneportal" className="inline-block mt-4 text-sm font-semibold text-blue-700 hover:underline">Til Stevneportal</RouterLink>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 mb-5">
              <div className="w-12 h-12 shrink-0 bg-blue-600 rounded-xl flex items-center justify-center">
                <CalendarClock className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-slate-900">
                  Mine stevner
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900"><FlaskConical className="w-3 h-3" /> Beta</span>
                </h1>
                <p className="text-sm text-slate-600">Påmeldinger og stevner fra Mitt DFS{beta.pilotKrets ? ` · ${beta.pilotKrets}` : ''}</p>
              </div>
            </div>

            {syncNeedsAttention && <div className="mb-4">{syncBanner}</div>}

            {prefsSaved === false && tab !== 'preferences' && (
              <div className="mb-4">
                <BetaActivation onActivated={savePrefs} onOpenPreferences={() => setTab('preferences')} />
              </div>
            )}

            <div role="tablist" className="grid grid-cols-3 gap-1 mb-4 bg-slate-100 rounded-lg p-1">
              {TABS.map(({ id, label, short, icon: Icon }) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  type="button"
                  onClick={() => setTab(id)}
                  aria-label={label}
                  className={`relative min-w-0 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 sm:py-2 rounded-md text-[11px] min-[400px]:text-xs sm:text-sm font-medium transition ${tab === id ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="max-w-full truncate sm:hidden">{short}</span>
                  <span className="hidden sm:inline">{label}</span>
                  {id === 'registrations' && (status?.value?.unseenChanges ?? 0) > 0 && (
                    <span className="absolute top-0.5 right-1 sm:static sm:ml-0.5 min-w-[1.25rem] rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold text-white text-center">{status!.value!.unseenChanges}</span>
                  )}
                </button>
              ))}
            </div>

            {tab === 'registrations' && <BetaRegistrations onChanged={loadStatus} />}
            {tab === 'events' && <BetaEventFinder key={prefs.samlag_ids.join(',')} mySamlag={prefs.samlag_ids} />}
            {tab === 'preferences' && <BetaPreferences pilotSamlag={beta.pilotSamlagIds} initial={prefs} saved={prefsSaved !== false} onSaved={savePrefs} />}

            {!syncNeedsAttention && syncBanner && <div className="mt-6">{syncBanner}</div>}

            <div className={`${!syncNeedsAttention && syncBanner ? 'mt-3' : 'mt-6'} rounded-xl border border-slate-200 bg-slate-50 p-4`}>
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-800"><ShieldCheck className="w-4 h-4 text-slate-600" /> Personvern</p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Feltassistenten leser offentlige stevnelister fra Mitt DFS på serveren, høyst noen ganger i døgnet. Bare treff som ser ut til å være deg
                lagres, og bare for din konto. Andre skytteres navn lagres ikke. Du får ingen SMS, e-post eller varsler. Opplysningene kan være
                ufullstendige eller forsinket – Mitt DFS er alltid fasit. Feltassistenten logger aldri inn hos DFS på dine vegne.
              </p>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
