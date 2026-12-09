import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import {
  activeUpcoming,
  formatDateTime,
  REGISTRATION_COLUMNS,
  rowToRegistration,
  safeDfsUrl,
  type BetaRegistration,
  type DfsRegistrationRow,
} from '../../../lib/dfs/beta-service';
import type { DfsRegistration } from '../../../lib/dfs/types';
import { MyRegistrations } from '../MyRegistrations';
import { ConfirmDialog } from '../../ConfirmDialog';
import { CHANGE_TONE_CLASS, changeLabels, labelsByRegistration, SYNCED_SOURCE_LABEL } from '../../../lib/dfs/change-labels';

interface ChangeRow {
  id: string;
  registration_id: string | null;
  kind: string;
  fields: unknown;
  summary: string;
  observed_at: string;
}

const btn = 'rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50';

export function BetaRegistrations({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<BetaRegistration[] | null>(null);
  const [changes, setChanges] = useState<ChangeRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [withdrawFor, setWithdrawFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [regs, ch] = await Promise.all([
      supabase.from('dfs_registrations').select(REGISTRATION_COLUMNS).order('day_date', { ascending: true }).limit(500),
      supabase.from('dfs_registration_changes').select('id,registration_id,kind,fields,summary,observed_at').is('seen_at', null).order('observed_at', { ascending: false }).limit(50),
    ]);
    if (regs.error || !Array.isArray(regs.data)) {
      setFailed(true);
      return;
    }
    const regRows = regs.data as unknown as DfsRegistrationRow[];
    const eventIds = [...new Set(regRows.map((r) => r.event_id).filter((x): x is string => !!x))];
    const links = new Map<string, string | null>();
    if (eventIds.length > 0) {
      const ev = await supabase.from('dfs_events').select('id,info_url').in('id', eventIds);
      for (const e of (ev.data ?? []) as { id: string; info_url: string | null }[]) links.set(e.id, safeDfsUrl(e.info_url));
    }
    setFailed(false);
    setRows(regRows.map((r) => rowToRegistration(r, r.event_id ? links.get(r.event_id) ?? null : null)));
    setChanges(ch.error || !Array.isArray(ch.data) ? [] : (ch.data as ChangeRow[]));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (id: string, status: BetaRegistration['userStatus'], supersededBy: string | null = null) => {
    setBusy(id);
    setActionError(null);
    const { error } = await supabase.rpc('dfs_set_registration_status', { p_id: id, p_status: status, p_superseded_by: supersededBy });
    setBusy(null);
    setMoveFor(null);
    if (error) setActionError('Endringen ble ikke lagret. Prøv igjen.');
    await load();
    onChanged();
  };

  const markSeen = async () => {
    setBusy('seen');
    const { error } = await supabase.rpc('dfs_mark_changes_seen', { p_ids: changes.map((c) => c.id) });
    setBusy(null);
    if (error) setActionError('Kunne ikke merke endringene som sett.');
    await load();
    onChanged();
  };

  const now = useMemo(() => new Date(), [rows]);
  const labels = useMemo(() => {
    const match = new Map((rows ?? []).map((r) => [r.key, r.match]));
    return labelsByRegistration(changes, (id) => match.get(id) === 'ambiguous' || match.get(id) === 'conflicting');
  }, [changes, rows]);

  if (failed) return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Kunne ikke hente påmeldingene dine. Prøv igjen senere.</p>;
  if (!rows) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 py-6 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" /> Henter påmeldinger …
      </div>
    );
  }

  const upcoming = activeUpcoming(rows, now);
  const upcomingKeys = new Set(upcoming.map((r) => r.key));
  const other = rows.filter((r) => !upcomingKeys.has(r.key));
  const byKey = new Map(rows.map((r) => [r.key, r]));

  const actions = (base: DfsRegistration) => {
    const r = byKey.get(base.key)!;
    const disabled = busy !== null;
    const candidates = rows.filter((c) => c.key !== r.key && c.externalEventId === r.externalEventId && c.userStatus !== 'withdrawn' && !c.missingFromLatest);
    return (
      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {busy === r.key && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
        {r.userStatus === 'withdrawn' ? (
          <>
            <span className="text-[11px] font-medium text-slate-600">Markert som trukket / ikke meg</span>
            <button type="button" disabled={disabled} onClick={() => setStatus(r.key, 'unconfirmed')} className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Gjenopprett</button>
          </>
        ) : (
          <>
            {r.userStatus !== 'confirmed' && r.match !== 'conflicting' && (
              <button type="button" disabled={disabled} onClick={() => setStatus(r.key, 'confirmed')} className={`${btn} border-emerald-300 text-emerald-800 hover:bg-emerald-50`}>
                {r.missingFromLatest ? 'Fortsatt påmeldt' : 'Dette er meg'}
              </button>
            )}
            {r.userStatus === 'confirmed' && (
              <button type="button" disabled={disabled} onClick={() => setStatus(r.key, 'unconfirmed')} className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Angre bekreftelse</button>
            )}
            {r.missingFromLatest && candidates.length > 0 && !r.supersededBy && (
              <button type="button" disabled={disabled} onClick={() => setMoveFor(moveFor === r.key ? null : r.key)} className={`${btn} border-blue-300 text-blue-800 hover:bg-blue-50`}>Flyttet …</button>
            )}
            {r.match === 'conflicting' || r.match === 'ambiguous' ? (
              <button type="button" disabled={disabled} onClick={() => setStatus(r.key, 'withdrawn')} className={`${btn} border-slate-300 text-slate-600 hover:bg-slate-50`}>Ikke meg</button>
            ) : (
              <button type="button" disabled={disabled} onClick={() => setWithdrawFor(r.key)} className={`${btn} border-slate-300 text-slate-600 hover:bg-slate-50`}>Marker som trukket</button>
            )}
          </>
        )}
        {moveFor === r.key && (
          <div className="w-full mt-1.5 rounded-lg border border-blue-200 bg-blue-50 p-2">
            <p className="text-[11px] font-medium text-blue-900 mb-1">Velg påmeldingen den ble flyttet til:</p>
            <div className="flex flex-col gap-1">
              {candidates.map((c) => (
                <button key={c.key} type="button" disabled={disabled} onClick={() => setStatus(r.key, r.userStatus, c.key)} className="text-left rounded-md bg-white border border-blue-200 px-2 py-1.5 text-xs text-slate-800 hover:border-blue-600 transition break-words">
                  {c.date ?? 'Ukjent dato'}{c.time ? ` kl. ${c.time}` : ''} · {c.exercise ?? 'Ukjent øvelse'}{c.targetNumber !== null ? ` · skive ${c.targetNumber}` : ''}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {changes.length > 0 && (
        <section className="rounded-xl border border-blue-200 bg-white p-4" aria-label="Endringer">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Bell className="w-4 h-4 text-blue-700" /> {changes.length} {changes.length === 1 ? 'nytt varsel' : 'nye varsler'} fra DFS</h3>
            <button type="button" disabled={busy !== null} onClick={markSeen} className={`${btn} border-blue-300 bg-white text-blue-800 hover:bg-blue-50`}>Merk som sett</button>
          </div>
          <ul className="divide-y divide-slate-200">
            {changes.slice(0, 10).map((c) => (
              <li key={c.id} className="py-2 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[...changeLabels(c.kind, c.fields), ...(c.registration_id && labels.get(c.registration_id)?.some((l) => l.text === 'Identitetskonflikt') ? [{ text: 'Identitetskonflikt', tone: 'danger' as const }] : [])].map((l) => (
                    <span key={l.text} className={`inline-flex items-center text-[11px] font-semibold border rounded-full px-2 py-0.5 ${CHANGE_TONE_CLASS[l.tone]}`}>{l.text}</span>
                  ))}
                  <span className="text-[11px] text-slate-500">{formatDateTime(c.observed_at)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-700 break-words">{c.summary}</p>
              </li>
            ))}
          </ul>
          {changes.length > 10 && <p className="mt-2 text-[11px] text-slate-500">Viser de 10 nyeste av {changes.length}.</p>}
          {changes.some((c) => c.kind === 'reconcile') && <p className="mt-2 text-[11px] text-slate-600">En påmelding ser ut til å være flyttet. Bruk «Flyttet …» eller «Marker som trukket» på påmeldingen som ikke lenger finnes.</p>}
        </section>
      )}
      {actionError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{actionError}</p>}
      <MyRegistrations
        registrations={upcoming}
        sourceLabel={SYNCED_SOURCE_LABEL}
        actions={actions}
        changeLabels={labels}
        emptyText="Ingen kommende påmeldinger funnet. Det kan bety at stevnedagene ikke er undersøkt ennå – sjekk statusen over."
      />
      {other.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700 hover:text-slate-900">Tidligere, flyttede og trukne ({other.length})</summary>
          <div className="mt-2">
            <MyRegistrations registrations={other} sourceLabel="Arkiv" actions={actions} changeLabels={labels} />
          </div>
        </details>
      )}
      <ConfirmDialog
        open={withdrawFor !== null}
        title="Marker som trukket?"
        message="Dette melder deg ikke av stevnet i Mitt DFS. Påmeldingen flyttes til «Tidligere, flyttede og trukne» her i appen, og du kan gjenopprette den senere."
        confirmText="Marker som trukket"
        variant="warning"
        onCancel={() => setWithdrawFor(null)}
        onConfirm={() => {
          const id = withdrawFor;
          setWithdrawFor(null);
          if (id) setStatus(id, 'withdrawn');
        }}
      />
    </div>
  );
}
