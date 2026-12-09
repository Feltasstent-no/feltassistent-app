import { detectImageSignature } from './scorecard/image-file';

/*
 * Lossless removal of camera metadata (GPS, device, time, comments, thumbnails) from new uploads.
 * Pixel data is copied byte for byte; only the EXIF orientation survives so photos still display upright.
 * Anything that cannot be parsed safely is returned unchanged rather than risk a broken image.
 */

const JPEG_DROP = new Set([
  0xe1, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xeb, 0xec, 0xed, 0xef, 0xfe,
]);
const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
const WEBP_DROP = new Set(['EXIF', 'XMP ']);

function readExifOrientation(seg: Uint8Array): number | null {
  if (seg.length < 14 || String.fromCharCode(...seg.subarray(0, 4)) !== 'Exif') return null;
  const tiff = seg.subarray(6);
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const order = String.fromCharCode(tiff[0], tiff[1]);
  if (order !== 'II' && order !== 'MM') return null;
  const le = order === 'II';
  if (view.getUint16(2, le) !== 42) return null;
  const ifd = view.getUint32(4, le);
  if (ifd + 2 > tiff.length) return null;
  const count = view.getUint16(ifd, le);
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > tiff.length) return null;
    if (view.getUint16(at, le) === 0x0112) {
      const v = view.getUint16(at + 8, le);
      return v >= 1 && v <= 8 ? v : null;
    }
  }
  return null;
}

function orientationSegment(orientation: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
}

const isMpf = (seg: Uint8Array) => seg[4] === 0x4d && seg[5] === 0x50 && seg[6] === 0x46 && seg[7] === 0x00;

/** End of the primary image (just past EOI); phones append depth maps and previews with their own EXIF after it. */
function primaryImageEnd(b: Uint8Array, sos: number): number | null {
  let i = sos;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xd9) return i + 2;
    if (i + 4 > b.length) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    i += 2 + len;
    if (marker !== 0xda) continue;
    while (i + 1 < b.length) {
      if (b[i] === 0xff && b[i + 1] !== 0x00 && b[i + 1] !== 0xff && (b[i + 1] < 0xd0 || b[i + 1] > 0xd7)) break;
      i++;
    }
    if (i + 1 >= b.length) return null;
  }
  return null;
}

function stripJpeg(b: Uint8Array): Uint8Array[] | null {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let orientation: number | null = null;
  let removed = false;
  let insertAt = 1;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xda) {
      const end = primaryImageEnd(b, i);
      if (end === null) return null;
      if (end < b.length) removed = true;
      parts.push(b.subarray(i, end));
      if (!removed) return null;
      if (orientation && orientation !== 1) parts.splice(insertAt, 0, orientationSegment(orientation));
      return parts;
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    if (JPEG_DROP.has(marker) || (marker === 0xe2 && isMpf(seg))) {
      if (marker === 0xe1 && orientation === null) orientation = readExifOrientation(seg.subarray(4));
      removed = true;
    } else {
      parts.push(seg);
      if (marker === 0xe0) insertAt = parts.length;
    }
    i += 2 + len;
  }
  return null;
}

function stripPng(b: Uint8Array): Uint8Array[] | null {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let removed = false;
  let i = 8;
  while (i + 12 <= b.length) {
    const len = view.getUint32(i);
    const end = i + 12 + len;
    if (end > b.length) return null;
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    if (PNG_DROP.has(type)) removed = true;
    else parts.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return removed ? parts : null;
  }
  return null;
}

function stripWebp(b: Uint8Array): Uint8Array[] | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks: Uint8Array[] = [];
  let removed = false;
  let i = 12;
  while (i + 8 <= b.length) {
    const len = view.getUint32(i + 4, true);
    const end = i + 8 + len + (len & 1);
    if (end > b.length) return null;
    const type = String.fromCharCode(...b.subarray(i, i + 4));
    if (WEBP_DROP.has(type)) removed = true;
    else if (type === 'VP8X') {
      const copy = b.slice(i, end);
      copy[8] &= ~0x0c;
      chunks.push(copy);
    } else chunks.push(b.subarray(i, end));
    i = end;
  }
  if (!removed || i !== b.length) return null;
  const size = 4 + chunks.reduce((s, c) => s + c.length, 0);
  const header = b.slice(0, 12);
  new DataView(header.buffer).setUint32(4, size, true);
  return [header, ...chunks];
}

/** Returns the bytes without metadata, or null when there was nothing to remove or the file could not be parsed. */
export function stripImageMetadataBytes(bytes: Uint8Array, type: string): Uint8Array | null {
  const parts = type === 'image/jpeg' ? stripJpeg(bytes) : type === 'image/png' ? stripPng(bytes) : type === 'image/webp' ? stripWebp(bytes) : null;
  if (!parts) return null;
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export async function stripImageMetadata(file: File): Promise<File> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const actual = detectImageSignature(bytes.subarray(0, 16));
    const cleaned = actual ? stripImageMetadataBytes(bytes, actual) : null;
    return cleaned ? new File([cleaned], file.name, { type: file.type, lastModified: file.lastModified }) : file;
  } catch {
    return file;
  }
}

/** Real content type from the first bytes; storage must never label a PNG as JPEG. */
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export async function uploadTypeOf(blob: Blob): Promise<{ contentType: string; ext: string }> {
  const actual = detectImageSignature(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
  return actual ? { contentType: actual, ext: EXT[actual] } : { contentType: blob.type || 'application/octet-stream', ext: 'bin' };
}
