import type { CollectionImage, StoredObservation } from './collection-service';
import type { ImageObservation } from './consolidation';

export interface ImageCost {
  imageId: string;
  order: number;
  analyses: number;
  /** Readings that went to the AI service; reused and manual readings cost nothing. */
  aiCalls: number;
  /** Null when an AI reading has no reported cost. */
  costUsd: number | null;
  models: string[];
}

export interface CollectionCost {
  images: ImageCost[];
  analyses: number;
  aiCalls: number;
  reused: number;
  costUsd: number | null;
}

export function summarizeCollectionCost(images: CollectionImage[], observations: StoredObservation[]): CollectionCost {
  const perImage = images
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((img): ImageCost => {
      const own = observations.filter((o) => o.imageId === img.id);
      const ai = own.filter((o) => o.origin === 'ai');
      const costs = ai.map((o) => o.usage?.estimatedCostUsd ?? null);
      return {
        imageId: img.id,
        order: img.order,
        analyses: own.length,
        aiCalls: ai.length,
        costUsd: costs.some((c) => c === null) ? null : costs.reduce<number>((s, c) => s + (c as number), 0),
        models: [...new Set(ai.map((o) => o.model ?? o.usage?.model ?? 'ukjent'))],
      };
    });
  return {
    images: perImage,
    analyses: perImage.reduce((n, i) => n + i.analyses, 0),
    aiCalls: perImage.reduce((n, i) => n + i.aiCalls, 0),
    reused: observations.filter((o) => o.origin === 'reused').length,
    costUsd: perImage.some((i) => i.costUsd === null) ? null : perImage.reduce((s, i) => s + (i.costUsd as number), 0),
  };
}

/** The newest stored reading per image, in image order: what the consolidation uses. */
export function latestObservations(images: CollectionImage[], observations: StoredObservation[]): ImageObservation[] {
  return images
    .slice()
    .sort((a, b) => a.order - b.order)
    .flatMap((img) => {
      const latest = observations.filter((o) => o.imageId === img.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return latest ? [{ imageId: img.id, imageOrder: img.order, result: latest.reading }] : [];
    });
}
