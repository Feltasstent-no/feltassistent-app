import { useRef } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Images, Loader2, RefreshCw, ScanLine, Trash2 } from 'lucide-react';
import { sourcePartLabel } from '../../lib/scorecard/history-sources';
import type { CollectionItem, CollectionReading } from './useResultCollection';

interface Props {
  items: CollectionItem[];
  readings: Record<string, CollectionReading>;
  pendingPanels: Set<string>;
  adding: boolean;
  aiAvailable: boolean;
  onAdd: (files: File[]) => void;
  onRead: (imageId: string) => void;
  onRemove: (imageId: string) => void;
  onChoosePanel: (imageId: string) => void;
  onThumbError: (imageId: string) => void;
}

const ORIGIN: Record<CollectionReading['origin'], string> = { ai: 'Lest automatisk', reused: 'Tidligere lesing gjenbrukt', manual: 'Registrert manuelt' };

function statusOf(item: CollectionItem, reading: CollectionReading | undefined, panelPending: boolean): { text: string; tone: 'slate' | 'emerald' | 'amber' | 'red' | 'sky' } {
  if (item.busy === 'queued') return { text: 'I kø', tone: 'slate' };
  if (item.busy) return { text: 'Leser …', tone: 'sky' };
  if (panelPending) return { text: 'Velg skytter', tone: 'amber' };
  if (reading) return { text: ORIGIN[reading.origin], tone: 'emerald' };
  if (item.status === 'failed') return { text: 'Lesingen feilet', tone: 'red' };
  if (item.status === 'analyzing') return { text: 'Lesingen ble avbrutt', tone: 'amber' };
  return { text: 'Ikke lest', tone: 'slate' };
}

const TONE = {
  slate: 'bg-slate-100 text-slate-700',
  emerald: 'bg-emerald-100 text-emerald-800',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-800',
  sky: 'bg-sky-100 text-sky-800',
};

/** Added images with status per image. Reading only starts from a button; nothing is read on capture. */
export function CollectionImages({ items, readings, pendingPanels, adding, aiAvailable, onAdd, onRead, onRemove, onChoosePanel, onThumbError }: Props) {
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const take = (list: FileList | null) => {
    if (list && list.length > 0) onAdd(Array.from(list));
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5" aria-label="Resultatbilder">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Resultatbilder</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {items.length === 0 ? 'Legg til ett eller flere bilder av samme resultat.' : `${items.length} bilde${items.length === 1 ? '' : 'r'} · ${Object.keys(readings).length} lest`}
          </p>
        </div>
        {adding && <Loader2 className="w-5 h-5 animate-spin text-slate-400" aria-label="Lagrer bilde" />}
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          disabled={adding}
          className="min-h-[48px] flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-60"
        >
          <Camera className="w-4 h-4" />
          Ta bilde
        </button>
        <button
          type="button"
          onClick={() => pickRef.current?.click()}
          disabled={adding}
          className="min-h-[48px] flex items-center justify-center gap-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-60"
        >
          <Images className="w-4 h-4" />
          Velg bilder
        </button>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
        <input ref={pickRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
      </div>

      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => {
            const reading = readings[item.id];
            const panelPending = pendingPanels.has(item.id);
            const status = statusOf(item, reading, panelPending);
            return (
              <li key={item.id} className="flex gap-3 rounded-lg border border-slate-200 p-2 transition hover:border-slate-300">
                <div className="w-16 h-16 shrink-0 rounded-md bg-slate-100 overflow-hidden flex items-center justify-center">
                  {item.thumbUrl ? (
                    <img src={item.thumbUrl} alt={`Bilde ${item.order}`} className="w-full h-full object-cover" onError={() => onThumbError(item.id)} />
                  ) : (
                    <Images className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Bilde {item.order}
                    {reading?.result.sourceDetection && <span className="font-normal text-slate-500"> · {sourcePartLabel(reading.result.sourceDetection.id)}</span>}
                  </p>
                  <span className={`inline-flex items-center gap-1 mt-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[status.tone]}`}>
                    {status.tone === 'emerald' && <CheckCircle2 className="w-3 h-3" />}
                    {status.tone === 'red' && <AlertTriangle className="w-3 h-3" />}
                    {status.text}
                  </span>
                  {reading?.result.panel && <p className="text-[11px] text-slate-500 mt-1">Valgt skytter: panel {reading.result.panel.index + 1}</p>}
                  {item.error && <p className="text-xs text-red-700 mt-1">{item.error}</p>}
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  {panelPending ? (
                    <button type="button" onClick={() => onChoosePanel(item.id)} className="min-h-[36px] px-3 rounded-md bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 transition">
                      Velg
                    </button>
                  ) : (
                    !reading &&
                    aiAvailable && (
                      <button
                        type="button"
                        onClick={() => onRead(item.id)}
                        disabled={!!item.busy}
                        className="min-h-[36px] px-3 inline-flex items-center gap-1 rounded-md border border-emerald-600 text-emerald-700 text-xs font-semibold hover:bg-emerald-50 transition disabled:opacity-60"
                      >
                        {item.status === 'failed' ? <RefreshCw className="w-3.5 h-3.5" /> : <ScanLine className="w-3.5 h-3.5" />}
                        {item.status === 'failed' ? 'Prøv igjen' : 'Les'}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    disabled={!!item.busy}
                    aria-label={`Fjern bilde ${item.order}`}
                    className="min-h-[36px] px-3 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-red-700 hover:bg-red-50 transition disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
