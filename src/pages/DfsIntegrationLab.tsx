import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft, FileCode2, FlaskConical, Plus, Trash2, UserRound } from 'lucide-react';
import { CalendarFinder } from '../components/dfs-lab/CalendarFinder';
import { CoverageReport, ReconciliationList } from '../components/dfs-lab/CoverageReport';
import { Layout } from '../components/Layout';
import { MyRegistrations } from '../components/stevneportal/MyRegistrations';
import { StevneportalTile } from '../components/stevneportal/StevneportalTile';
import { useAuth } from '../contexts/AuthContext';
import { useAppBack } from '../lib/use-app-back';
import { resolveLabAccess } from '../lib/scorecard/access';
import { localHtmlAdapter } from '../lib/dfs/local-html-adapter';
import { entryListCounts, MAX_DFS_HTML_BYTES } from '../lib/dfs/entry-list-parser';
import { findOwnRegistrations, listScope } from '../lib/dfs/profile-match';
import { getDfsProfile } from '../lib/dfs/profile-source';
import { confirmRegistration, documentFingerprint, EMPTY_REGISTRATIONS, mergeObservation, resolveReconciliation, upcomingRegistrations, type RegistrationChange } from '../lib/dfs/registrations';
import { buildSyntheticEntryListHtml, SYNTHETIC_PROFILE, SYNTHETIC_SOURCE_URL } from '../lib/dfs/synthetic-fixture';
import { buildSyntheticCalendarHtml } from '../lib/dfs/synthetic-calendar';
import { MAX_DFS_CALENDAR_BYTES, parseDfsCalendar, type DfsCalendarResult } from '../lib/dfs/calendar-parser';
import { classifyDuplicates, detectDfsDocumentType, eventCoverage, secondaryDayConflict, type CoverageDocument } from '../lib/dfs/coverage';
import { parseDfsGeography, type DfsGeography } from '../lib/dfs/geography';
import type { DfsAdapterResult, DfsEventIdSource, DfsProfile } from '../lib/dfs/types';

/*
 * Admin-only proof of concept. Documents are read in the browser and kept in memory only:
 * no request to DFS, no AI, nothing stored, and only counts (never other shooters' names) are shown.
 */

interface PendingDoc {
  id: string;
  fileName: string;
  html: string;
  sourceUrl: string;
}

interface ParsedDoc {
  id: string;
  fileName: string;
  html: string;
  fingerprint: string;
  result: DfsAdapterResult;
  observedAt: string;
}

interface CalendarDoc {
  id: string;
  fileName: string;
  result: DfsCalendarResult;
  geography: DfsGeography;
}

const MAX_FILES = 10;
const EMPTY_PROFILE: DfsProfile = { fullName: null, club: null, className: null, dfsShooterId: null };
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const todayIso = () => new Date().toISOString().slice(0, 10);

export function DfsIntegrationLab() {
  const { user, isAdmin, loading } = useAuth();
  const access = resolveLabAccess({ loading, hasUser: !!user, isAdmin });
  const goBack = useAppBack('/admin');

  const [pending, setPending] = useState<PendingDoc[]>([]);
  const [docs, setDocs] = useState<ParsedDoc[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [profileMode, setProfileMode] = useState<'own' | 'synthetic'>('own');
  const [ownProfile, setOwnProfile] = useState<DfsProfile | null>(null);
  const [synthetic, setSynthetic] = useState<DfsProfile>(SYNTHETIC_PROFILE);
  const [confirmed, setConfirmed] = useState<Record<string, string>>({});
  const [decisions, setDecisions] = useState<Record<string, 'moved' | 'separate'>>({});
  const [calendars, setCalendars] = useState<CalendarDoc[]>([]);
  const [unknownDocs, setUnknownDocs] = useState<string[]>([]);
  const [referenceDate, setReferenceDate] = useState(todayIso);

  useEffect(() => {
    if (access !== 'allowed' || !user) return;
    let cancelled = false;
    getDfsProfile(user.id).then((p) => !cancelled && setOwnProfile(p));
    return () => {
      cancelled = true;
    };
  }, [access, user]);

  const profile = profileMode === 'own' ? ownProfile ?? EMPTY_PROFILE : synthetic;

  const coverageDocs = useMemo(
    () => docs.flatMap((d): CoverageDocument[] => (d.result.list ? [{ id: d.id, fileName: d.fileName, html: d.html, list: d.result.list }] : [])),
    [docs],
  );
  const duplicates = useMemo(() => classifyDuplicates(coverageDocs), [coverageDocs]);
  const coverage = useMemo(() => eventCoverage(coverageDocs.filter((d) => duplicates.find((x) => x.id === d.id)?.kind !== 'identical_content')), [coverageDocs, duplicates]);
  const names = useMemo(() => Object.fromEntries(docs.map((d) => [d.id, d.fileName])), [docs]);

  const merged = useMemo(() => {
    let state = EMPTY_REGISTRATIONS;
    const log: { doc: ParsedDoc; changes: RegistrationChange[] }[] = [];
    for (const doc of docs) {
      const list = doc.result.list;
      if (!list) {
        log.push({ doc, changes: [] });
        continue;
      }
      if (duplicates.find((x) => x.id === doc.id)?.kind === 'identical_layout') {
        log.push({ doc, changes: [{ kind: 'duplicate_document' }] });
        continue;
      }
      const registrations = findOwnRegistrations(list, profile, doc.observedAt);
      const step = mergeObservation(state, { fingerprint: doc.fingerprint, scope: listScope(list), registrations, observedAt: doc.observedAt });
      state = step.state;
      log.push({ doc, changes: step.changes });
    }
    for (const [key, at] of Object.entries(confirmed)) state = confirmRegistration(state, key, at);
    for (const [id, decision] of Object.entries(decisions)) state = resolveReconciliation(state, id, decision);
    return { state, log };
  }, [docs, profile, confirmed, decisions, duplicates]);

  const ownFound = useMemo(() => new Set(merged.state.registrations.map((r) => r.externalEventId).filter((id): id is string => !!id)), [merged.state.registrations]);
  const reference = useMemo(() => new Date(`${referenceDate}T00:00:00`), [referenceDate]);
  const upcoming = Number.isNaN(reference.getTime()) ? [] : upcomingRegistrations(merged.state.registrations, reference);
  const next = upcoming[0] ?? null;

  const addFiles = async (files: FileList | null) => {
    setFileError(null);
    if (!files) return;
    const picked = [...files].slice(0, Math.max(0, MAX_FILES - pending.length - docs.length));
    const added: PendingDoc[] = [];
    for (const f of picked) {
      if (f.size > Math.min(MAX_DFS_HTML_BYTES, MAX_DFS_CALENDAR_BYTES)) {
        setFileError(`${f.name} er større enn 3 MB og ble hoppet over.`);
        continue;
      }
      added.push({ id: crypto.randomUUID(), fileName: f.name, html: await f.text(), sourceUrl: '' });
    }
    setPending((p) => [...p, ...added]);
  };

  const parsePending = async () => {
    const parsed: ParsedDoc[] = [];
    const cals: CalendarDoc[] = [];
    const unknown: string[] = [];
    for (const p of pending) {
      const type = detectDfsDocumentType(p.html);
      if (type === 'calendar') cals.push({ id: p.id, fileName: p.fileName, result: parseDfsCalendar(p.html), geography: parseDfsGeography(p.html) });
      else if (type === 'entry_list') {
        const result = await localHtmlAdapter.load({ html: p.html, sourceUrl: p.sourceUrl.trim() || null });
        parsed.push({ id: p.id, fileName: p.fileName, html: p.html, fingerprint: documentFingerprint(p.html), result, observedAt: new Date().toISOString() });
      } else unknown.push(p.fileName);
    }
    setDocs((d) => [...d, ...parsed]);
    setCalendars((c) => [...c, ...cals]);
    setUnknownDocs(unknown);
    setPending([]);
  };

  const addSyntheticCalendar = () => {
    const html = buildSyntheticCalendarHtml({ withCanceled: true });
    setCalendars((c) => [...c, { id: crypto.randomUUID(), fileName: 'Syntetisk kalender', result: parseDfsCalendar(html), geography: parseDfsGeography(html) }]);
  };

  const addSynthetic = async (variant: 'base' | 'update') => {
    const html =
      variant === 'base'
        ? buildSyntheticEntryListHtml()
        : buildSyntheticEntryListHtml({ overrides: { '3-1': null, '5-4': { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, ${SYNTHETIC_PROFILE.className}` } } });
    const result = await localHtmlAdapter.load({ html, sourceUrl: SYNTHETIC_SOURCE_URL });
    setDocs((d) => [...d, { id: crypto.randomUUID(), fileName: variant === 'base' ? 'Syntetisk lagoppsett' : 'Syntetisk oppdatering (ny skytetid)', html, fingerprint: documentFingerprint(html), result, observedAt: new Date().toISOString() }]);
    setProfileMode('synthetic');
    setReferenceDate('2026-11-01');
  };

  if (access === 'loading') {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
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
          <p className="text-slate-600">DFS-laben er kun tilgjengelig for administratorer.</p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto pb-24 md:pb-8 space-y-6">
        <button type="button" onClick={goBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition">
          <ArrowLeft className="w-4 h-4" />
          Tilbake
        </button>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center">
            <FlaskConical className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">DFS Integration Lab</h1>
            <p className="text-slate-600 text-sm">Kalender, lagoppsett og mine påmeldinger – lokal test. Ingen kontakt med DFS, ingen AI, ingenting lagres.</p>
          </div>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h2 className="font-semibold text-slate-900">1. Dokumenter</h2>
          <p className="text-xs text-slate-600">Lagre arrangementskalenderen og lagoppsett-sider fra Mitt DFS som HTML eller tekst (.html, .htm, .txt) og last dem opp her. Dokumenttypen gjenkjennes automatisk, og dokumentene leses bare i denne nettleseren.</p>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition cursor-pointer">
              <Plus className="w-4 h-4" /> Velg filer
              <input type="file" accept=".html,.htm,.txt,text/html,text/plain" multiple className="sr-only" onChange={(e) => void addFiles(e.target.files).then(() => (e.target.value = ''))} />
            </label>
            <button type="button" onClick={() => void addSynthetic('base')} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">
              Syntetisk eksempel
            </button>
            <button type="button" onClick={() => void addSynthetic('update')} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">
              Syntetisk oppdatering
            </button>
            <button type="button" onClick={addSyntheticCalendar} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">
              Syntetisk kalender
            </button>
            {(docs.length > 0 || calendars.length > 0) && (
              <button type="button" onClick={() => { setDocs([]); setCalendars([]); setConfirmed({}); setDecisions({}); setUnknownDocs([]); }} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 transition">
                <Trash2 className="w-4 h-4" /> Tøm
              </button>
            )}
          </div>
          {fileError && <p className="text-xs text-red-700">{fileError}</p>}
          {unknownDocs.length > 0 && <p className="text-xs text-red-700">Ukjent dokumenttype (verken kalender eller lagoppsett): {unknownDocs.join(', ')}</p>}
          {pending.length > 0 && (
            <div className="space-y-2">
              {pending.map((p) => (
                <div key={p.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-900 min-w-0"><FileCode2 className="w-4 h-4 text-slate-500 shrink-0" /><span className="truncate">{p.fileName}</span></span>
                    <button type="button" onClick={() => setPending((l) => l.filter((x) => x.id !== p.id))} className="text-xs font-medium text-slate-500 hover:text-red-700">Fjern</button>
                  </div>
                  <p className="text-[11px] text-slate-500">{{ calendar: 'Gjenkjent som kalender', entry_list: 'Gjenkjent som lagoppsett', unknown: 'Ukjent dokumenttype' }[detectDfsDocumentType(p.html)]}</p>
                  <input
                    className={input}
                    placeholder="Kildeadresse (https://mittdfs.no/...?eventId=...&type=...)"
                    value={p.sourceUrl}
                    onChange={(e) => setPending((l) => l.map((x) => (x.id === p.id ? { ...x, sourceUrl: e.target.value } : x)))}
                  />
                </div>
              ))}
              <button type="button" onClick={() => void parsePending()} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition">
                Les {pending.length} dokument{pending.length === 1 ? '' : 'er'}
              </button>
            </div>
          )}
        </section>

        {calendars.map((c) => (
          <CalendarFinder key={c.id} fileName={c.fileName} result={c.result} geography={c.geography} coverage={coverage} />
        ))}

        {merged.log.map(({ doc, changes }) => (
          <DocumentReport key={doc.id} doc={doc} changes={changes} dayWarning={doc.result.list ? secondaryDayConflict(doc.result.list, doc.fileName) : null} />
        ))}

        <CoverageReport coverage={coverage} duplicates={duplicates} names={names} ownFound={ownFound} />

        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><UserRound className="w-5 h-5 text-blue-700" /> 2. Profil for matching</h2>
          <div role="radiogroup" aria-label="Profil" className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-slate-50">
            {(['own', 'synthetic'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={profileMode === m} onClick={() => setProfileMode(m)} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${profileMode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
                {m === 'own' ? 'Min profil' : 'Syntetisk testprofil'}
              </button>
            ))}
          </div>
          {profileMode === 'own' ? (
            <p className="text-sm text-slate-700">
              {ownProfile ? `${ownProfile.fullName ?? 'Navn mangler'} · ${ownProfile.club ?? 'skytterlag mangler'} · klasse ${ownProfile.className ?? 'ukjent'}${ownProfile.dfsShooterId ? ` · DFS-ID ${ownProfile.dfsShooterId}` : ''}` : 'Leser profilen …'}
              <span className="block text-xs text-slate-500 mt-1">Profilen leses bare og endres aldri.</span>
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {([['fullName', 'Fullt navn'], ['club', 'Skytterlag'], ['className', 'Klasse'], ['dfsShooterId', 'DFS-skytter-ID']] as const).map(([k, label]) => (
                <label key={k} className="text-xs font-medium text-slate-700">
                  {label}
                  <input className={`${input} mt-1`} value={synthetic[k] ?? ''} onChange={(e) => setSynthetic((s) => ({ ...s, [k]: e.target.value.trim() ? e.target.value : null }))} />
                </label>
              ))}
            </div>
          )}
        </section>

        <MyRegistrations
          registrations={merged.state.registrations}
          sourceLabel="Lokal test – ikke lagret"
          onConfirm={(key) => setConfirmed((c) => ({ ...c, [key]: new Date().toISOString() }))}
          emptyText={docs.length === 0 ? 'Last opp et dokument eller bruk det syntetiske eksempelet.' : 'Ingen påmeldinger matcher profilen.'}
        />

        <ReconciliationList candidates={merged.state.reconciliation} onDecide={(id, decision) => setDecisions((d) => ({ ...d, [id]: decision }))} />

        <section className="space-y-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="font-semibold text-slate-900">3. Mitt neste stevne – forhåndsvisning av flisen</h2>
            <label className="text-xs font-medium text-slate-700">
              Referansedato
              <input type="date" className={`${input} mt-1`} value={referenceDate} onChange={(e) => setReferenceDate(e.target.value)} />
            </label>
          </div>
          <StevneportalTile next={next} moreCount={Math.max(0, upcoming.length - 1)} />
          <p className="text-xs text-slate-500">{next ? 'Slik vil flisen se ut med en kommende påmelding.' : 'Ingen kommende påmelding etter referansedatoen – flisen er uendret.'} Ikke aktivert på dashboardet.</p>
        </section>
      </div>
    </Layout>
  );
}

const CHANGE_TEXT: Record<RegistrationChange['kind'], string> = {
  duplicate_document: 'Samme dokument er allerede lest – ingenting registrert på nytt.',
  new: 'Ny påmelding',
  updated: 'Oppdatert',
  unchanged: 'Uendret',
  missing: 'Ikke funnet i dette dokumentet (ikke tolket som avmelding)',
  reconcile: 'Mulig flytting fra en annen dag – venter på din avgjørelse',
};

const FIELD_TEXT = { time: 'skytetid', targetNumber: 'skive', relayOrder: 'lag', className: 'klasse' } as const;

const ID_SOURCE_TEXT: Record<DfsEventIdSource, string> = { source_url: 'kildeadresse', form_action: 'skjema i dokumentet', return_url: 'ReturnUrl-lenke' };

function DocumentReport({ doc, changes, dayWarning }: { doc: ParsedDoc; changes: RegistrationChange[]; dayWarning: string | null }) {
  const { list, issues } = doc.result;
  const counts = list ? entryListCounts(list) : null;
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3" aria-label={`Dokument ${doc.fileName}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 truncate">{doc.fileName}</p>
          <h3 className="font-semibold text-slate-900">{list?.eventName ?? 'Stevnenavn ikke funnet'}</h3>
          <p className="text-sm text-slate-600">{list?.organizer ?? 'Arrangør ikke funnet'}{list?.externalEventId ? ` · stevne-ID ${list.externalEventId}` : ''}</p>
          {list && list.eventIdCandidates.length > 0 && (
            <p className="text-xs text-slate-500">
              ID-kilder: {list.eventIdCandidates.map((c) => `${c.id} (${ID_SOURCE_TEXT[c.source]})`).join(', ')}
            </p>
          )}
        </div>
        {counts && (
          <div className="grid grid-cols-4 gap-2 text-center">
            {([['Lag', counts.relays], ['Skiver', counts.slots], ['Påmeldt', counts.entered], ['Tomme', counts.empty]] as const).map(([l, v]) => (
              <div key={l} className="rounded-lg bg-slate-50 px-2 py-1">
                <p className="text-base font-bold text-slate-900">{v}</p>
                <p className="text-[10px] uppercase tracking-wide text-slate-500">{l}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      {list && list.days.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {list.days.map((d) => (
            <span key={d.index} className={`rounded-full px-2 py-0.5 text-xs font-medium ${d.selected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
              {d.date ?? '?'} · {d.exercise ?? 'ukjent øvelse'}
            </span>
          ))}
        </div>
      )}
      {list && list.relays.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-medium">#</th>
                <th className="py-1 pr-3 font-medium">Skytetid</th>
                <th className="py-1 pr-3 font-medium">Offisielt lag</th>
                <th className="py-1 font-medium">Påmeldt / skiver</th>
              </tr>
            </thead>
            <tbody>
              {list.relays.map((r) => (
                <tr key={r.order} className="border-t border-slate-100">
                  <td className="py-1 pr-3 text-slate-500">{r.order}</td>
                  <td className="py-1 pr-3 font-medium text-slate-900">{r.time ?? 'Ukjent'}</td>
                  <td className="py-1 pr-3 text-slate-700">{r.officialNumber ?? '–'}</td>
                  <td className="py-1 text-slate-700">{r.slots.filter((s) => s.shooterName).length} / {r.slots.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dayWarning && (
        <p className="flex items-start gap-1.5 text-xs text-amber-800"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> {dayWarning}</p>
      )}
      {issues.length > 0 && (
        <ul className="space-y-1">
          {issues.map((i) => (
            <li key={i.code} className={`flex items-start gap-1.5 text-xs ${i.severity === 'error' ? 'text-red-700' : 'text-amber-800'}`}>
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> {i.message}
            </li>
          ))}
        </ul>
      )}
      {changes.length > 0 && (
        <ul className="space-y-0.5 text-xs text-slate-700">
          {changes.map((c, i) => (
            <li key={i}>
              {CHANGE_TEXT[c.kind]}
              {c.kind === 'updated' && `: ${c.fields.map((f) => FIELD_TEXT[f]).join(', ')}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
