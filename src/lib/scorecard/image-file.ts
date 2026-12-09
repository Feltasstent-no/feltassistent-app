export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export interface ImageFileInfo {
  name: string;
  type: string;
  sizeBytes: number;
  width: number;
  height: number;
  sha256: string;
}

export type ImageCheck = { ok: true } | { ok: false; message: string };

export function checkImageFile(file: { type: string; size: number }): ImageCheck {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, message: 'Kun JPEG, PNG og WEBP støttes.' };
  }
  if (file.size === 0) return { ok: false, message: 'Filen er tom.' };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, message: 'Filen er større enn 25 MB.' };
  return { ok: true };
}

/** Must match MAX_IMAGE_BYTES in the scorecard-analyze edge function. */
export const AI_MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export function checkImageForAi(info: { type: string; sizeBytes: number }): ImageCheck {
  const base = checkImageFile({ type: info.type, size: info.sizeBytes });
  if (!base.ok) return base;
  if (info.sizeBytes > AI_MAX_IMAGE_BYTES) {
    return { ok: false, message: 'AI-avlesning støtter bilder opptil 8 MB. Komprimer eller beskjær bildet først.' };
  }
  return { ok: true };
}

export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

/** File type from the first bytes; the browser's MIME type is only a claim. */
export function detectImageSignature(bytes: Uint8Array): AcceptedImageType | null {
  const at = (i: number, ...v: number[]) => v.every((b, k) => bytes[i + k] === b);
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

export async function checkImageSignature(file: Blob, claimedType: string): Promise<ImageCheck> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const actual = detectImageSignature(head);
  if (!actual) return { ok: false, message: 'Filen er ikke et gyldig JPEG-, PNG- eller WEBP-bilde.' };
  if (actual !== claimedType) return { ok: false, message: 'Filinnholdet stemmer ikke med filtypen.' };
  return { ok: true };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function readDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Bildet kunne ikke leses.'));
    img.src = url;
  });
}

/** Everything stays in the browser: no upload, no storage. */
export async function inspectImageFile(file: File, objectUrl: string): Promise<ImageFileInfo> {
  const [buffer, dims] = await Promise.all([file.arrayBuffer(), readDimensions(objectUrl)]);
  return {
    name: file.name,
    type: file.type,
    sizeBytes: file.size,
    width: dims.width,
    height: dims.height,
    sha256: await sha256Hex(buffer),
  };
}
