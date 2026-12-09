import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeForImport } from '../../lib/scorecard/ai-client';
import {
  acceptPanelCandidate,
  addCollectionImage,
  cancelCollection,
  discardPanels,
  downloadOriginal,
  fetchParallelReadLimit,
  findPendingCollection,
  findReusableObservation,
  forgetCollection,
  loadCollection,
  loadPanelCandidates,
  openCollection,
  recallCollectionKey,
  recordCollectionObservation,
  rememberCollection,
  removeCollectionImage,
  setCollectionImageStatus,
  stashPanels,
  type CollectionImage,
  type CollectionMode,
} from '../../lib/scorecard/collection-service';
import { checkImageFile, inspectImageFile } from '../../lib/scorecard/image-file';
import { stripImageMetadata } from '../../lib/image-metadata';
import { runQueue } from '../../lib/scorecard/read-queue';
import { signedOriginalUrl, supabaseImportBackend as backend } from '../../lib/scorecard/import-service';
import type { ScorecardAiUsage } from '../../lib/scorecard/ai-contract';
import type { LabImage } from '../../lib/scorecard/lab-session';
import type { ScorecardResult } from '../../lib/scorecard/types';

export interface CollectionReading {
  observationId: string;
  origin: 'ai' | 'reused' | 'manual';
  result: ScorecardResult;
  model: string | null;
  usage: ScorecardAiUsage | null;
  readerWarnings: string[];
}

export interface PanelChoice {
  panels: ScorecardResult[];
  usage: ScorecardAiUsage | null;
  model: string | null;
  promptVersion: string | null;
  readerWarnings: string[];
}

export interface CollectionItem extends CollectionImage {
  /** Local file while this page is open; after a reload the private original is fetched on demand. */
  local: LabImage | null;
  thumbUrl: string | null;
  busy: 'queued' | 'reading' | null;
  error: string | null;
}

export type CollectionPhase = 'starting' | 'ready' | 'failed';

/**
 * State of one multi-image import. Images are stored privately as soon as they are added, so the
 * collection survives reloads and app switches. Nothing is read automatically: every paid reading
 * starts from a user action, and an earlier reading of the same file is reused at no cost.
 */
export function useResultCollection(mode: CollectionMode, sessionId: string | null) {
  const [phase, setPhase] = useState<CollectionPhase>('starting');
  const [importId, setImportId] = useState<string | null>(null);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [readings, setReadings] = useState<Record<string, CollectionReading>>({});
  const [panelChoices, setPanelChoices] = useState<Record<string, PanelChoice>>({});
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const keyRef = useRef<string | null>(null);
  const openRef = useRef<Promise<string | null> | null>(null);
  const itemsRef = useRef<CollectionItem[]>([]);
  itemsRef.current = items;
  const readingsRef = useRef(readings);
  readingsRef.current = readings;
  const panelsRef = useRef(panelChoices);
  panelsRef.current = panelChoices;
  /** Images with a reading in progress; guards against reading the same image twice. */
  const inFlight = useRef(new Set<string>());

  const patchItem = useCallback((id: string, patch: Partial<CollectionItem>) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  const ensureOpen = useCallback((): Promise<string | null> => {
    if (importId) return Promise.resolve(importId);
    if (openRef.current) return openRef.current;
    const key = keyRef.current ?? crypto.randomUUID();
    keyRef.current = key;
    openRef.current = openCollection(backend, key, mode, sessionId).then((r) => {
      openRef.current = null;
      if (!r.ok) {
        setError(r.message);
        return null;
      }
      rememberCollection({ key, mode, sessionId });
      setImportId(r.value.importId);
      return r.value.importId;
    });
    return openRef.current;
  }, [importId, mode, sessionId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let key = recallCollectionKey(mode, sessionId);
      if (!key && sessionId) key = (await findPendingCollection(mode, sessionId))?.key ?? null;
      if (cancelled) return;
      if (!key) {
        setPhase('ready');
        return;
      }
      keyRef.current = key;
      const opened = await openCollection(backend, key, mode, sessionId);
      if (cancelled) return;
      if (!opened.ok) {
        // A finished or discarded collection is not resumed; the next image starts a new one.
        forgetCollection(mode, sessionId);
        keyRef.current = null;
        setPhase('ready');
        return;
      }
      const loaded = await loadCollection(opened.value.importId);
      if (cancelled) return;
      if (!loaded.ok) {
        setError(loaded.message);
        setPhase('failed');
        return;
      }
      rememberCollection({ key, mode, sessionId });
      setImportId(opened.value.importId);
      const urls = await Promise.all(loaded.value.images.map((i) => signedOriginalUrl(i.storagePath)));
      if (cancelled) return;
      setItems(loaded.value.images.map((i, n) => ({ ...i, local: null, thumbUrl: urls[n], busy: null, error: null })));
      const next: Record<string, CollectionReading> = {};
      for (const o of loaded.value.observations) {
        next[o.imageId] = { observationId: o.id, origin: o.origin, result: o.reading, model: o.model, usage: o.usage, readerWarnings: [] };
      }
      setReadings(next);
      const candidates = await loadPanelCandidates(opened.value.importId);
      if (cancelled) return;
      const choices: Record<string, PanelChoice> = {};
      for (const row of candidates) {
        const image = loaded.value.images.find((i) => i.id === row.image_id);
        const ok = image && !next[image.id] ? acceptPanelCandidate(row, opened.value.importId, image) : null;
        if (ok && image) choices[image.id] = ok;
        else void discardPanels(backend, row.image_id);
      }
      setPanelChoices(choices);
      setPhase('ready');
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, sessionId]);

  useEffect(
    () => () => {
      for (const i of itemsRef.current) if (i.local) URL.revokeObjectURL(i.local.url);
    },
    [],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setError(null);
      setAdding(true);
      try {
        const id = await ensureOpen();
        if (!id) return;
        for (const picked of files) {
          const check = checkImageFile(picked);
          if (!check.ok) {
            setError(`${picked.name}: ${check.message}`);
            continue;
          }
          const file = await stripImageMetadata(picked);
          const url = URL.createObjectURL(file);
          let image: LabImage;
          try {
            image = { url, file, info: await inspectImageFile(file, url) };
          } catch {
            URL.revokeObjectURL(url);
            setError(`${file.name}: bildet kunne ikke leses.`);
            continue;
          }
          const added = await addCollectionImage(backend, id, image);
          if (!added.ok) {
            URL.revokeObjectURL(url);
            setError(added.message);
            if (/maks antall|for store/.test(added.message)) break;
            continue;
          }
          if (added.value.existing) {
            URL.revokeObjectURL(url);
            setError(`${file.name} er allerede lagt til.`);
            continue;
          }
          const { existing: _existing, ...img } = added.value;
          setItems((list) => [...list, { ...img, local: image, thumbUrl: url, busy: null, error: null }].sort((a, b) => a.order - b.order));
        }
      } finally {
        setAdding(false);
      }
    },
    [ensureOpen],
  );

  const remove = useCallback(
    async (imageId: string) => {
      const r = await removeCollectionImage(backend, imageId);
      if (!r.ok) {
        patchItem(imageId, { error: r.message });
        return;
      }
      setItems((list) => {
        const gone = list.find((i) => i.id === imageId);
        if (gone?.local) URL.revokeObjectURL(gone.local.url);
        return list.filter((i) => i.id !== imageId);
      });
      setReadings(({ [imageId]: _r, ...rest }) => rest);
      setPanelChoices(({ [imageId]: _p, ...rest }) => rest);
    },
    [patchItem],
  );

  /** Signed links last five minutes; a broken thumbnail asks for a new one without reloading the page. */
  const renewThumb = useCallback(
    async (imageId: string) => {
      const item = itemsRef.current.find((i) => i.id === imageId);
      if (!item || item.local) return;
      patchItem(imageId, { thumbUrl: await signedOriginalUrl(item.storagePath) });
    },
    [patchItem],
  );

  const localImage = useCallback(
    async (item: CollectionItem): Promise<LabImage | null> => {
      if (item.local) return item.local;
      const blob = await downloadOriginal(item.storagePath);
      if (!blob) return null;
      const file = new File([blob], item.fileName, { type: item.mimeType });
      const url = URL.createObjectURL(file);
      try {
        const image = { url, file, info: await inspectImageFile(file, url) };
        patchItem(item.id, { local: image, thumbUrl: url });
        return image;
      } catch {
        URL.revokeObjectURL(url);
        return null;
      }
    },
    [patchItem],
  );

  /** Fetches stored originals (no reading) so crops and the panel picker can show them after a reload. */
  const loadImages = useCallback(
    async (imageIds: string[]) => {
      await Promise.all(
        itemsRef.current.filter((i) => imageIds.includes(i.id) && !i.local).map((i) => localImage(i)),
      );
    },
    [localImage],
  );

  const store = useCallback(
    async (item: CollectionItem, reading: Omit<CollectionReading, 'observationId'>, promptVersion: string | null, panelIndex: number | null) => {
      const r = await recordCollectionObservation(backend, item.id, {
        origin: reading.origin,
        model: reading.model,
        promptVersion,
        reading: reading.result,
        panelIndex,
        usage: reading.usage,
        needsReview: reading.readerWarnings.length > 0 || reading.result.sourceDetection?.uncertain === true,
      });
      if (!r.ok) {
        patchItem(item.id, { busy: null, error: r.message });
        return;
      }
      setReadings((all) => ({ ...all, [item.id]: { ...reading, observationId: r.value.observationId } }));
      patchItem(item.id, { busy: null, error: null, status: 'analyzed' });
    },
    [patchItem],
  );

  /** Reuses an earlier reading of the same file when there is one; otherwise exactly one paid reading. */
  const readOnce = useCallback(
    async (item: CollectionItem, opts: { forceNew?: boolean }) => {
      const imageId = item.id;
      patchItem(imageId, { busy: 'reading', error: null });

      if (!opts.forceNew) {
        const earlier = await findReusableObservation(item.sha256);
        if (earlier) {
          await store(item, { origin: 'reused', result: earlier.reading, model: earlier.model, usage: null, readerWarnings: [] }, earlier.promptVersion, earlier.panelIndex);
          return;
        }
      }

      const image = await localImage(item);
      if (!image) {
        patchItem(imageId, { busy: null, error: 'Bildet kunne ikke hentes. Prøv igjen.' });
        return;
      }
      await setCollectionImageStatus(backend, imageId, 'analyzing');
      const res = await analyzeForImport(image);
      if (!res.ok) {
        await setCollectionImageStatus(backend, imageId, 'failed');
        patchItem(imageId, { busy: null, status: 'failed', error: res.errors[0] ?? 'Lesingen feilet.' });
        return;
      }
      if (res.panels.length > 1) {
        const choice: PanelChoice = { panels: res.panels, usage: res.usage, model: res.usage.model, promptVersion: res.promptVersion, readerWarnings: res.readerWarnings };
        const kept = await stashPanels(backend, imageId, choice);
        setPanelChoices((all) => ({ ...all, [imageId]: choice }));
        patchItem(imageId, { busy: null, status: 'needs_review', error: kept ? null : 'Panelvalget kunne ikke mellomlagres. Velg panel før du lukker siden.' });
        return;
      }
      await store(item, { origin: 'ai', result: res.result, model: res.usage.model, usage: res.usage, readerWarnings: res.readerWarnings }, res.promptVersion, res.result.panel?.index ?? null);
    },
    [localImage, patchItem, store],
  );

  const read = useCallback(
    async (imageId: string, opts: { forceNew?: boolean } = {}) => {
      const item = itemsRef.current.find((i) => i.id === imageId);
      if (!item || item.busy === 'reading' || inFlight.current.has(imageId)) return;
      if (!opts.forceNew && (readingsRef.current[imageId] || panelsRef.current[imageId])) {
        patchItem(imageId, { busy: null });
        return;
      }
      inFlight.current.add(imageId);
      try {
        await readOnce(item, opts);
      } finally {
        inFlight.current.delete(imageId);
      }
    },
    [patchItem, readOnce],
  );

  /** «Les alle»: unread images in order, at most the server-set number at a time; each image at most once. */
  const readAll = useCallback(async () => {
    const ids = itemsRef.current
      .filter((i) => !i.busy && !readingsRef.current[i.id] && !panelsRef.current[i.id] && !inFlight.current.has(i.id))
      .map((i) => i.id);
    if (ids.length === 0) return;
    setItems((list) => list.map((i) => (ids.includes(i.id) ? { ...i, busy: 'queued', error: null } : i)));
    const limit = await fetchParallelReadLimit();
    await runQueue(ids, limit, (id) => read(id));
  }, [read]);

  /** Only the chosen panel is stored; the other shooters' results are dropped here. */
  const choosePanel = useCallback(
    async (imageId: string, panel: ScorecardResult | null) => {
      const choice = panelChoices[imageId];
      const item = itemsRef.current.find((i) => i.id === imageId);
      setPanelChoices(({ [imageId]: _p, ...rest }) => rest);
      if (!choice || !item) return;
      if (!panel) {
        await discardPanels(backend, imageId);
        return;
      }
      patchItem(imageId, { busy: 'reading' });
      await store(item, { origin: 'ai', result: panel, model: choice.model, usage: choice.usage, readerWarnings: choice.readerWarnings }, choice.promptVersion, panel.panel?.index ?? null);
    },
    [panelChoices, patchItem, store],
  );

  const discard = useCallback(async () => {
    if (importId) await cancelCollection(backend, importId);
    forgetCollection(mode, sessionId);
    for (const i of itemsRef.current) if (i.local) URL.revokeObjectURL(i.local.url);
    keyRef.current = null;
    setImportId(null);
    setItems([]);
    setReadings({});
    setPanelChoices({});
  }, [importId, mode, sessionId]);

  const finished = useCallback(() => forgetCollection(mode, sessionId), [mode, sessionId]);

  /** After the server turned this collection into a supplement, resume it under the new session. */
  const moved = useCallback(
    (nextMode: CollectionMode, nextSessionId: string) => {
      forgetCollection(mode, sessionId);
      if (keyRef.current) rememberCollection({ key: keyRef.current, mode: nextMode, sessionId: nextSessionId });
    },
    [mode, sessionId],
  );

  return { phase, importId, items, readings, panelChoices, error, adding, addFiles, remove, read, readAll, loadImages, choosePanel, renewThumb, discard, finished, moved, ensureOpen };
}
