import { useEffect, useMemo, useState } from 'react';
import { Coins, Layers, Loader2, RefreshCw } from 'lucide-react';
import { listRecentCollections, loadCollection, type CollectionImage, type CollectionListItem, type StoredObservation } from '../../lib/scorecard/collection-service';
import { latestObservations, summarizeCollectionCost } from '../../lib/scorecard/collection-lab';
import { consolidate } from '../../lib/scorecard/consolidation';
import { SOURCE_TYPE_LABELS } from '../../lib/scorecard/history-sources';

const MODE_LABELS: Record<string, string> = { new_session: 'Ny økt', supplement_active: 'Aktiv økt', supplement_saved: 'Lagret økt' };
const STATUS_LABELS: Record<string, string> = { pending: 'Pågår', completed: 'Lagret', failed: 'Feilet', cancelled: 'Forkastet' };
const ORIGIN_LABELS: Record<string, string> = { ai: 'AI', reused: 'Gjenbrukt', manual: 'Manuell' };

const usd = (v: number | null) => (v === null ? 'ukjent' : `$${v.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`);

/** Read-only view of stored multi-image collections: readings, consolidation and cost. Makes no AI calls. */
export function ScorecardCollectionLab() {
  const [list, setList] = useState<CollectionListItem[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState<{ images: CollectionImage[]; observations: StoredObservation[] } | 'loading' | 'failed' | null>(null);

  const refresh = () => {
    setList(null);
    void listRecentCollections().then(setList);
  };
  useEffect(refresh, []);

  useEffect(() => {
    if (!selected) return setData(null);
    let cancelled = false;
    setData('loading');
    void loadCollection(selected, true).then((r) => !cancelled && setData(r.ok ? r.value : 'failed'));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const loaded = data && typeof data === 'object' ? data : null;
  const cost = useMemo(() => (loaded ? summarizeCollectionCost(loaded.images, loaded.observations) : null), [loaded]);
  const merged = useMemo(() => {
    if (!loaded) return null;
    const obs = latestObservations(loaded.images, loaded.observations);
    return obs.length > 0 ? consolidate(obs) : null;
  }, [loaded]);

  return (
    <section className="mt-8 bg-white border border-slate-200 rounded-xl p-4" aria-label="Flerbildeimporter">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Layers className="w-4 h-4 text-slate-400" /> Flerbildeimporter (egne, siste 10)
        </h2>
        <button type="button" onClick={refresh} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 transition" aria-label="Oppdater listen">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
      <p className="text-xs text-slate-500 mb-3">Viser lagrede lesinger, sammenstilling og kostnad per bilde. Ingen nye lesinger startes herfra.</p>

      {list === null ? (
        <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
      ) : list.length === 0 ? (
        <p className="text-sm text-slate-500">Ingen flerbildeimporter ennå.</p>
      ) : (
        <div className="flex flex-wrap gap-2 mb-4">
          {list.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelected((s) => (s === c.id ? null : c.id))}
              className={`rounded-lg border px-3 py-1.5 text-xs transition ${selected === c.id ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
            >
              {new Date(c.createdAt).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' })} · {MODE_LABELS[c.mode ?? ''] ?? 'Ukjent'} · {STATUS_LABELS[c.status] ?? c.status}
            </button>
          ))}
        </div>
      )}

      {data === 'loading' && <Loader2 className="w-5 h-5 animate-spin text-slate-400" />}
      {data === 'failed' && <p className="text-sm text-red-700">Importen kunne ikke hentes.</p>}

      {loaded && cost && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              ['Bilder', String(loaded.images.length)],
              ['Lesinger', String(cost.analyses)],
              ['AI-kall', `${cost.aiCalls}${cost.reused > 0 ? ` (+${cost.reused} gjenbrukt)` : ''}`],
              ['Kostnad', usd(cost.costUsd)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 border border-slate-200 py-2">
                <p className="text-sm font-semibold text-slate-900">{v}</p>
                <p className="text-[11px] text-slate-500">{k}</p>
              </div>
            ))}
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-1.5 font-medium">Bilde</th>
                <th className="py-1.5 font-medium">Lesinger</th>
                <th className="py-1.5 font-medium">Modell</th>
                <th className="py-1.5 font-medium text-right">
                  <Coins className="inline w-3.5 h-3.5" /> Kostnad
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cost.images.map((i) => {
                const own = loaded.observations.filter((o) => o.imageId === i.imageId);
                const source = own[0]?.reading.sourceDetection?.type;
                return (
                  <tr key={i.imageId}>
                    <td className="py-1.5 text-slate-800">
                      {i.order}
                      {source && <span className="text-slate-500"> · {SOURCE_TYPE_LABELS[source] ?? source}</span>}
                    </td>
                    <td className="py-1.5 text-slate-600">{own.map((o) => ORIGIN_LABELS[o.origin]).join(', ') || 'Ikke lest'}</td>
                    <td className="py-1.5 text-slate-600">{i.models.join(', ') || '—'}</td>
                    <td className="py-1.5 text-right font-medium text-slate-900">{i.aiCalls > 0 ? usd(i.costUsd) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {merged && (
            <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
              <p className="font-semibold text-slate-900">Sammenstilling av siste lesing per bilde</p>
              <p>
                {merged.result.series.length} serier · {merged.conflicts.length} avvik ({merged.unresolved} uten standardvalg)
                {merged.mixedSource && ' · blandede kildetyper'}
              </p>
              {[...merged.warnings, ...merged.notes].map((t) => (
                <p key={t} className="text-slate-600">– {t}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
