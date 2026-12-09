import { useCallback, useEffect, useState } from 'react';
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import { Activity, AlertOctagon as OctagonX, AlertTriangle, CalendarClock, Gauge, Loader2, Lock, Play, Power, RefreshCw, RotateCcw, Timer, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { classifyBackendError, formatDateTime, HEARTBEAT_DECISION_TEXT, NOT_INSTALLED_TEXT, parseAdminOverview, type DfsAdminOverview } from '../lib/dfs/beta-service';
import { ConfirmDialog } from './ConfirmDialog';
import { DfsSettingsForm } from './dfs-admin/DfsSettingsForm';
import { DfsJobHistory } from './dfs-admin/DfsJobHistory';
import { DfsCoveragePanel } from './dfs-admin/DfsCoveragePanel';

type Load = { kind: 'loading' } | { kind: 'ready'; data: DfsAdminOverview } | { kind: 'unavailable'; text: string };
type Pending = 'sync' | 'stop' | null;

const RPC_ERRORS: Record<string, string> = {
  integration_disabled: 'Slå på hovedbryteren før bakgrunnssynk.',
};

function rpcErrorText(e: { code?: string; message?: string }): string {
  if (classifyBackendError(e) === 'not_installed') return NOT_INSTALLED_TEXT;
  const known = Object.keys(RPC_ERRORS).find((k) => e.message?.includes(k));
  if (known) return RPC_ERRORS[known];
  if (classifyBackendError(e) === 'not_allowed') return 'Ingen administratortilgang.';
  return 'Handlingen feilet. Prøv igjen.';
}

async function syncErrorText(e: unknown): Promise<string> {
  if (e instanceof FunctionsHttpError) {
    const status = e.context?.status;
    if (status === 404) return 'Serverfunksjonen for DFS-synk er ikke distribuert.';
    const body = await e.context.json().catch(() => null);
    return typeof body?.error === 'string' ? `Synk avvist: ${body.error}` : `Synk feilet (HTTP ${status}).`;
  }
  if (e instanceof FunctionsFetchError || e instanceof FunctionsRelayError) return 'Fikk ikke kontakt med serverfunksjonen. Den er trolig ikke distribuert.';
  return 'Synk feilet.';
}

export function AdminDfsIntegration() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('dfs_admin_overview');
    if (error) {
      setLoad({ kind: 'unavailable', text: classifyBackendError(error) === 'not_installed' ? NOT_INSTALLED_TEXT : rpcErrorText(error) });
      return;
    }
    const parsed = parseAdminOverview(data);
    setLoad(parsed ? { kind: 'ready', data: parsed } : { kind: 'unavailable', text: 'Uventet svar fra databasen. Ingen verdier vises.' });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = async (label: string, fn: () => Promise<string | null>, okText: string) => {
    setBusy(label);
    setNotice(null);
    const err = await fn();
    setBusy(null);
    setNotice(err ? { ok: false, text: err } : { ok: true, text: okText });
    await refresh();
  };

  const rpc = (fn: string, args?: Record<string, unknown>) => async () => {
    const { error } = await supabase.rpc(fn, args);
    return error ? rpcErrorText(error) : null;
  };

  const setIntegration = (on: boolean) => run('integration', rpc('dfs_admin_update_settings', { p: { integration_enabled: on } }), on ? 'Integrasjonen er slått på. Ingen forespørsler sendes før synk startes.' : 'Integrasjonen og bakgrunnssynk er slått av.');
  const setBackground = (on: boolean) =>
    run(
      'background',
      rpc('dfs_admin_set_background', { p_enabled: on }),
      on ? 'Bakgrunnssynk er slått på. Den eksterne scheduleren starter synk når den er forfalt.' : 'Bakgrunnssynk er slått av. Heartbeats gir ingen DFS-trafikk.',
    );
  const syncNow = () =>
    run(
      'sync',
      async () => {
        const { data, error } = await supabase.functions.invoke('dfs-sync', { body: { trigger: 'manual' } });
        if (error) return syncErrorText(error);
        return data && typeof data === 'object' && 'status' in data ? null : 'Uventet svar fra serverfunksjonen.';
      },
      'Synkroniseringen er ferdig. Se historikken under.',
    );
  const saveSettings = async (payload: Record<string, unknown>) => {
    const { error } = await supabase.rpc('dfs_admin_update_settings', { p: payload });
    if (!error) await refresh();
    return error ? rpcErrorText(error) : null;
  };

  if (load.kind === 'loading') {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 py-8 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" /> Henter status …
      </div>
    );
  }

  if (load.kind === 'unavailable') {
    return (
      <div className="space-y-4">
        <Header />
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4" /> {load.text}
          </p>
          <p className="text-xs text-amber-900/80 mt-1">
            Ingen brytere, tellere eller historikk vises før databasedelen er installert. Det sendes ingen forespørsler til DFS.
          </p>
        </div>
      </div>
    );
  }

  const d = load.data;
  const s = d.settings;
  const now = Date.now();
  const paused = s.autoPausedUntil && new Date(s.autoPausedUntil).getTime() > now;
  const blocked = s.blockedUntil && new Date(s.blockedUntil).getTime() > now;
  const errorEntries = Object.entries(d.errors24h);
  const usedPct = Math.min(100, Math.round((d.requests24h / Math.max(s.maxRequestsPer24h, 1)) * 100));

  return (
    <div className="space-y-4">
      <Header onRefresh={refresh} />

      {notice && <p className={`rounded-lg px-3 py-2 text-sm font-medium ${notice.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>{notice.text}</p>}

      {(paused || blocked || s.locked) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1.5">
          {paused && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4" /> Automatisk pause til {formatDateTime(s.autoPausedUntil)} ({s.autoPauseReason ?? 'ukjent årsak'}).
              <button type="button" disabled={!!busy} onClick={() => run('resume', rpc('dfs_admin_resume'), 'Pausen er opphevet.')} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 transition">
                <RotateCcw className="w-3.5 h-3.5" /> Gjenoppta
              </button>
            </div>
          )}
          {blocked && <p className="flex items-center gap-2 text-sm text-amber-900"><OctagonX className="w-4 h-4" /> DFS har avvist trafikk ({s.blockedCause ?? 'ukjent'}). Sperret til {formatDateTime(s.blockedUntil)}.</p>}
          {s.locked && <p className="flex items-center gap-2 text-sm text-amber-900"><Lock className="w-4 h-4" /> En kjøring pågår (jobblås aktiv).</p>}
        </div>
      )}

      <section className="grid sm:grid-cols-2 gap-3">
        <Switch
          title="Hovedbryter"
          text="Tillater synkronisering. Av: ingen forespørsler til DFS."
          on={s.integrationEnabled}
          busy={busy === 'integration'}
          disabled={!!busy}
          onChange={setIntegration}
        />
        <Switch
          title="Bakgrunnssynk"
          text={`Ekstern scheduler sender heartbeat hvert 5. min; DFS hentes kun når synk er forfalt (hver ${s.syncIntervalHours}. time).`}
          on={s.backgroundSyncEnabled}
          busy={busy === 'background'}
          disabled={!!busy || (!s.integrationEnabled && !s.backgroundSyncEnabled)}
          onChange={setBackground}
        />
      </section>

      <section className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy || !s.integrationEnabled || s.locked} onClick={() => setPending('sync')} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition">
          {busy === 'sync' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Synk nå
        </button>
        <button type="button" disabled={!!busy || (!s.integrationEnabled && !s.backgroundSyncEnabled)} onClick={() => setPending('stop')} className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 transition">
          <OctagonX className="w-4 h-4" /> Stopp alt
        </button>
        {!s.integrationEnabled && <p className="w-full text-xs text-slate-500">Synk nå krever at hovedbryteren er på.</p>}
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={Gauge} label="Trafikkbudsjett igjen" value={`${d.budgetRemaining} / ${s.maxRequestsPer24h}`} sub={`${d.requests24h} brukt siste 24 t`} bar={usedPct} />
        <Stat icon={CalendarClock} label="Stevner" value={String(d.events)} sub={`Lagrede dager (også passerte): ${d.days.examined} undersøkt · ${d.days.pending} ikke undersøkt`} />
        <Stat icon={Activity} label="Egne påmeldinger funnet" value={String(d.registrations)} sub={d.days.structureChanged > 0 ? `${d.days.structureChanged} dager med endret struktur` : 'Ingen strukturendringer'} />
        <Stat icon={Users} label="Betabrukere" value={`${d.betaUsers.active} aktive`} sub={`${d.betaUsers.total} registrert totalt`} />
      </section>

      <section className="grid sm:grid-cols-2 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-2"><Timer className="w-4 h-4 text-slate-600" /> Ekstern scheduler</h3>
          <dl className="text-xs text-slate-700 space-y-1">
            <Row k="Scheduler konfigurert" v={d.scheduler.configured ? 'Ja – heartbeat mottatt siste 15 min' : d.scheduler.lastHeartbeatAt ? 'Stille – ingen heartbeat siste 15 min' : 'Nei – ingen heartbeat mottatt'} />
            <Row k="Siste autentiserte heartbeat" v={formatDateTime(d.scheduler.lastHeartbeatAt)} />
            <Row k="Siste beslutning" v={d.scheduler.lastHeartbeatDecision ? HEARTBEAT_DECISION_TEXT[d.scheduler.lastHeartbeatDecision] ?? d.scheduler.lastHeartbeatDecision : '–'} />
            <Row k="Heartbeats siste 24 t" v={String(d.scheduler.heartbeats24h)} />
            <Row k="Siste faktiske DFS-synk" v={formatDateTime(d.scheduler.lastSyncAt)} />
            <Row k="Neste planlagte DFS-synk" v={nextSyncText(d.scheduler)} />
            <Row k="Delvis jobb venter" v={d.scheduler.continuationPending ? 'Ja – fortsetter ved neste heartbeat' : 'Nei'} />
            <Row k="Pause mellom forespørsler" v={`${s.minRequestIntervalMs / 1000} s`} />
            <Row k="Maks per kjøring" v={String(s.maxRequestsPerRun)} />
          </dl>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-2"><AlertTriangle className="w-4 h-4 text-slate-600" /> Feilstatus siste 24 t</h3>
          {errorEntries.length === 0 ? (
            <p className="text-xs text-slate-500">Ingen feil registrert.</p>
          ) : (
            <dl className="text-xs text-slate-700 space-y-1">
              {errorEntries.map(([k, v]) => <Row key={k} k={k} v={String(v)} />)}
            </dl>
          )}
          <p className="mt-2 text-xs text-slate-600">Alvorlige feil på rad: {s.consecutiveSeriousErrors} av {s.maxSeriousErrors} før auto-pause.</p>
        </div>
      </section>

      <DfsSettingsForm key={JSON.stringify(s)} settings={s} onSave={saveSettings} />
      <DfsCoveragePanel refreshKey={d.jobs[0]?.startedAt ?? ''} />
      <DfsJobHistory jobs={d.jobs} />

      <ConfirmDialog
        open={pending === 'sync'}
        title="Start synkronisering mot DFS?"
        message={`Dette sender faktiske forespørsler til mittdfs.no (maks ${s.maxRequestsPerRun}, minst ${s.minRequestIntervalMs / 1000} s mellom hver). Budsjett igjen: ${d.budgetRemaining}. Kun prosjekteier skal starte dette.`}
        confirmLabel="Start synk"
        variant="warning"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          setPending(null);
          syncNow();
        }}
      />
      <ConfirmDialog
        open={pending === 'stop'}
        title="Stoppe all DFS-trafikk?"
        message="Hovedbryter og bakgrunnssynk slås av og jobblåsen frigis. Heartbeats fra scheduleren gir deretter ingen DFS-trafikk. En forespørsel som allerede er sendt fullføres, men resultatet forkastes."
        confirmLabel="Stopp alt"
        variant="danger"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          setPending(null);
          run('stop', rpc('dfs_admin_stop_all'), 'All DFS-trafikk er stoppet.');
        }}
      />
    </div>
  );
}

function Header({ onRefresh }: { onRefresh?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">DFS Integration Monitor</h2>
        <p className="text-sm text-slate-600">Automatisk stevneintegrasjon (beta). Alle brytere er av som standard. Ingen deltakernavn vises her.</p>
      </div>
      {onRefresh && (
        <button type="button" onClick={onRefresh} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition" aria-label="Oppdater">
          <RefreshCw className="w-4 h-4 text-slate-600" />
        </button>
      )}
    </div>
  );
}

function Switch({ title, text, on, busy, disabled, onChange }: { title: string; text: string; on: boolean; busy: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-4 transition ${on ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-white'}`}>
      <Power className={`w-5 h-5 shrink-0 ${on ? 'text-emerald-700' : 'text-slate-400'}`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-900">{title} <span className={`ml-1 text-xs font-semibold ${on ? 'text-emerald-700' : 'text-slate-500'}`}>{on ? 'På' : 'Av'}</span></p>
        <p className="text-xs text-slate-600">{text}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${on ? 'bg-emerald-600' : 'bg-slate-300'}`}
      >
        {busy ? <Loader2 className="absolute left-1/2 -translate-x-1/2 w-4 h-4 animate-spin text-white" /> : <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />}
      </button>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub, bar }: { icon: typeof Gauge; label: string; value: string; sub: string; bar?: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500"><Icon className="w-3.5 h-3.5" /> {label}</p>
      <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
      {bar !== undefined && (
        <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div className={`h-full rounded-full ${bar >= 90 ? 'bg-red-500' : bar >= 60 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${bar}%` }} />
        </div>
      )}
      <p className="mt-1 text-xs text-slate-600">{sub}</p>
    </div>
  );
}

function nextSyncText(m: DfsAdminOverview['scheduler']): string {
  if (m.nextSyncKind === 'off') return 'Ikke planlagt (bryter av)';
  if (m.nextSyncKind === 'no_users') return 'Ikke planlagt (ingen aktive betabrukere)';
  if (m.nextSyncKind === 'unknown' || !m.nextSyncAt) return 'Ukjent';
  const when = formatDateTime(m.nextSyncAt);
  if (m.nextSyncKind === 'first') return `Første synk ved neste heartbeat (fra ${when})`;
  if (m.nextSyncKind === 'continuation') return `Fortsettelse ved neste heartbeat (fra ${when})`;
  return `${when} (første heartbeat etter)`;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{k}</dt>
      <dd className="font-medium text-slate-800 text-right">{v}</dd>
    </div>
  );
}
