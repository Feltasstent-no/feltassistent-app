import { useEffect, useMemo, useState } from 'react';
import { getSessionImport, getSessionSources, getShotsForSeries, signedOriginalUrl, type SessionImport, type SessionSources } from '../../lib/scorecard/import-service';
import { buildHistoryView, type HistoryView } from '../../lib/scorecard/history-view';
import { loadStoredImage, primaryImportId, type StoredImageState } from '../../lib/scorecard/history-sources';
import type { ViewImage } from '../../lib/scorecard/lab-session';
import type { TrainingShotRow } from '../../types/database';

export type OriginalImageState = StoredImageState<ViewImage>;

export interface SessionImportData {
  loading: boolean;
  error: string | null;
  /** The import that created the session; null for manual sessions, even if they were supplemented. */
  record: SessionImport | null;
  view: HistoryView | null;
  /** Every completed import of the session, including supplements, with their originals. */
  sources: SessionSources;
  /** Stored shots, used only when the confirmed result cannot be rebuilt. */
  shots: TrainingShotRow[];
  original: OriginalImageState;
  /** Per stored source image (multi-image import), keyed by source image id. */
  sourceImages: Record<string, OriginalImageState>;
}

function loadImage(url: string): Promise<ViewImage | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 ? { url, info: { width: img.naturalWidth, height: img.naturalHeight } } : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const loadStored = (path: string): Promise<OriginalImageState> => loadStoredImage(path, signedOriginalUrl, loadImage);

type State = Omit<SessionImportData, 'view'>;

/** Reads the stored imports for a session. Only database and storage reads; never a new reading. */
export function useSessionImport(sessionId: string, seriesIds: string[]): SessionImportData {
  const [state, setState] = useState<State>({ loading: true, error: null, record: null, sources: { imports: [], images: [] }, shots: [], original: { state: 'none' }, sourceImages: {} });
  const seriesKey = seriesIds.join(',');

  useEffect(() => {
    let cancelled = false;
    const patch = (p: Partial<State>) => !cancelled && setState((s) => ({ ...s, ...p }));
    const patchImage = (id: string, img: OriginalImageState) => !cancelled && setState((s) => ({ ...s, sourceImages: { ...s.sourceImages, [id]: img } }));

    (async () => {
      const [src, shots] = await Promise.all([getSessionSources(sessionId), getShotsForSeries(seriesKey ? seriesKey.split(',') : [])]);
      patch({ sources: src.data, shots: shots.data, error: src.error ?? shots.error });
      const primary = primaryImportId(src.data.imports);
      if (!primary) return patch({ loading: false, record: null });

      const r = await getSessionImport(primary);
      if (r.error || !r.data) return patch({ loading: false, record: null, error: r.error });
      const record = r.data;
      const own = src.data.images.filter((i) => i.import_id === primary);
      patch({
        loading: false,
        record,
        original: record.storage_path ? { state: 'loading' } : { state: 'none' },
        sourceImages: Object.fromEntries(own.map((i) => [i.id, { state: 'loading' } as OriginalImageState])),
      });
      // Crops are drawn from these in-memory images, so they keep working after the signed link expires.
      await Promise.all([
        ...own.map(async (i) => patchImage(i.id, await loadStored(i.storage_path))),
        record.storage_path ? loadStored(record.storage_path).then((original) => patch({ original })) : Promise.resolve(),
      ]);
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionId, seriesKey]);

  const failedKey = Object.entries(state.sourceImages).filter(([, v]) => v.state === 'failed').map(([k]) => k).join(',');
  const pathsKey = state.sources.images.map((i) => i.id + '=' + i.storage_path).join(',');
  useEffect(() => {
    if (!failedKey) return;
    let cancelled = false;
    const paths = new Map(pathsKey.split(',').map((e) => e.split('=') as [string, string]));
    const retry = () => {
      if (document.visibilityState !== 'visible') return;
      for (const id of failedKey.split(',')) {
        const path = paths.get(id);
        if (!path) continue;
        void loadStored(path).then((img) => !cancelled && img.state === 'ready' && setState((s) => ({ ...s, sourceImages: { ...s.sourceImages, [id]: img } })));
      }
    };
    document.addEventListener('visibilitychange', retry);
    window.addEventListener('online', retry);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', retry);
      window.removeEventListener('online', retry);
    };
  }, [failedKey, pathsKey]);

  const view = useMemo(() => (state.record ? buildHistoryView(state.record) : null), [state.record]);
  return { ...state, view };
}
