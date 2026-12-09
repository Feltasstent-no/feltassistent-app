import { stripImageMetadata, stripImageMetadataBytes, uploadTypeOf } from './image-metadata';
import trainingServiceSource from './training-session-service.ts?raw';
import trainingDetailSource from '../pages/TrainingDetail.tsx?raw';
import uploadQueueSource from './upload-queue.ts?raw';
import matchServiceSource from './match-service.ts?raw';
import holdImageUploadSource from '../components/competition/HoldImageUpload.tsx?raw';
import matchActiveSource from '../pages/MatchActive.tsx?raw';

/* OPT-IMG-01 / IMG-02 / IMG-03: synthetic bytes only, no real photos. */

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const seg = (marker: number, payload: number[]) => [0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff, ...payload];
const has = (hay: Uint8Array, needle: number[]) => {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let k = 0; k < needle.length; k++) if (hay[i + k] !== needle[k]) continue outer;
    return true;
  }
  return false;
};

/** Little-endian EXIF with Orientation plus a fake GPS marker string the test can look for. */
function exif(orientation: number) {
  const tiff = [0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
  return seg(0xe1, [...ascii('Exif'), 0, 0, ...tiff, ...ascii('GPS-62.1N-6.1E')]);
}
const JFIF = seg(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const DQT = seg(0xdb, [0, ...new Array(64).fill(1)]);
const SOS = seg(0xda, [1, 1, 0, 0, 0x3f, 0]);
const SCAN = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const EOI = [0xff, 0xd9];
const jpeg = (...parts: number[][]) => new Uint8Array([0xff, 0xd8, ...parts.flat()]);

test('JPEG: GPS/EXIF fjernes, orientering beholdes, bildedata uendret', () => {
  const input = jpeg(JFIF, exif(6), DQT, SOS, SCAN, EOI);
  const out = stripImageMetadataBytes(input, 'image/jpeg');
  assert(out, 'ingenting fjernet');
  assert(!has(out!, ascii('GPS-62')), 'GPS-tekst finnes fortsatt');
  assert(has(out!, [0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06]), 'orientering 6 mangler');
  assert(has(out!, [...SOS, ...SCAN, ...EOI]), 'skannedata endret');
  assert(has(out!, DQT), 'kvantiseringstabell mangler');
});

test('JPEG: orientering 1 gir ingen ny EXIF, kommentar fjernes', () => {
  const out = stripImageMetadataBytes(jpeg(JFIF, exif(1), seg(0xfe, ascii('Kamera X')), DQT, SOS, SCAN, EOI), 'image/jpeg');
  assert(out && !has(out, ascii('Exif')) && !has(out, ascii('Kamera X')), 'metadata igjen');
});

test('JPEG: vedlagte bilder etter EOI (dybdekart/forhåndsvisning) kuttes', () => {
  const tail = [0xff, 0xd8, ...exif(1), ...EOI];
  const out = stripImageMetadataBytes(jpeg(JFIF, DQT, SOS, SCAN, EOI, tail), 'image/jpeg');
  assert(out && out[out.length - 2] === 0xff && out[out.length - 1] === 0xd9 && !has(out, ascii('GPS-62')), 'vedlegg ikke kuttet');
});

test('JPEG uten metadata returneres urørt (null), ødelagt fil endres ikke', () => {
  assert(stripImageMetadataBytes(jpeg(JFIF, DQT, SOS, SCAN, EOI), 'image/jpeg') === null, 'ren fil ble endret');
  assert(stripImageMetadataBytes(new Uint8Array([0xff, 0xd8, 0x00, 0x01, 0x02]), 'image/jpeg') === null, 'ødelagt fil ble endret');
});

test('JPEG: XMP og IPTC fjernes, fargeprofil og Adobe-segment beholdes, ny orientering kan leses igjen', () => {
  const xmp = seg(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/'), 0, ...ascii('<x:xmpmeta>GPS-62.1N</x:xmpmeta>')]);
  const iptc = seg(0xed, [...ascii('Photoshop 3.0'), 0, ...ascii('8BIM-Fotograf-Testar')]);
  const icc = seg(0xe2, [...ascii('ICC_PROFILE'), 0, 1, 1, 9, 9]);
  const adobe = seg(0xee, [...ascii('Adobe'), 0, 100, 0, 0, 0, 0, 1]);
  const out = stripImageMetadataBytes(jpeg(JFIF, exif(8), xmp, iptc, icc, adobe, DQT, SOS, SCAN, EOI), 'image/jpeg');
  assert(out, 'ingenting fjernet');
  assert(!has(out!, ascii('xmpmeta')) && !has(out!, ascii('GPS-62')), 'XMP/GPS igjen');
  assert(!has(out!, ascii('8BIM-Fotograf')), 'IPTC igjen');
  assert(has(out!, icc) && has(out!, adobe), 'fargeprofil eller Adobe-segment fjernet');
  assert(out![0] === 0xff && out![1] === 0xd8 && has(out!, JFIF), 'ugyldig filstart');
  const again = stripImageMetadataBytes(out!, 'image/jpeg');
  assert(again && has(again, [0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x08]), 'innsatt orientering kan ikke leses');
});

test('Rensing følger faktisk innhold selv om filnavn/type er feil, og type endres ikke', async () => {
  const file = new File([jpeg(JFIF, exif(3), DQT, SOS, SCAN, EOI)], 'bilde.png', { type: 'image/png' });
  const out = await stripImageMetadata(file);
  const bytes = new Uint8Array(await out.arrayBuffer());
  assert(!has(bytes, ascii('GPS-62')), 'GPS igjen ved feil merket fil');
  assert(out.type === 'image/png', 'påstått type ble endret i stillhet');
  assert((await uploadTypeOf(out)).contentType === 'image/jpeg', 'opplastingstype følger ikke innholdet');
});

function pngChunk(type: string, data: number[]) {
  const len = data.length;
  return [(len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff, ...ascii(type), ...data, 0, 0, 0, 0];
}
test('PNG: tekst- og EXIF-biter fjernes, bildebiter beholdes', () => {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const input = new Uint8Array([...sig, ...pngChunk('IHDR', new Array(13).fill(1)), ...pngChunk('tEXt', ascii('GPS-62.1N')), ...pngChunk('IDAT', [9, 9, 9]), ...pngChunk('IEND', [])]);
  const out = stripImageMetadataBytes(input, 'image/png');
  assert(out && !has(out, ascii('GPS-62')) && has(out, ascii('IDAT')) && has(out, ascii('IEND')), 'PNG feil');
});

test('WEBP: EXIF-bit fjernes, flagg og RIFF-størrelse rettes', () => {
  const chunk = (type: string, data: number[]) => [...ascii(type), data.length & 0xff, 0, 0, 0, ...data, ...(data.length & 1 ? [0] : [])];
  const body = [...ascii('WEBP'), ...chunk('VP8X', [0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...chunk('VP8 ', [1, 2, 3, 4]), ...chunk('EXIF', ascii('GPS-62.1N'))];
  const input = new Uint8Array([...ascii('RIFF'), body.length & 0xff, 0, 0, 0, ...body]);
  const out = stripImageMetadataBytes(input, 'image/webp');
  assert(out && !has(out, ascii('GPS-62')), 'EXIF igjen');
  assert((out![20] & 0x08) === 0, 'EXIF-flagg ikke fjernet');
  assert(new DataView(out!.buffer).getUint32(4, true) === out!.length - 8, 'feil RIFF-størrelse');
});

test('IMG-03: filtype bestemmes av innholdet, ikke av påstått type', async () => {
  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], { type: 'image/jpeg' });
  const t = await uploadTypeOf(png);
  assert(t.contentType === 'image/png' && t.ext === 'png', JSON.stringify(t));
  assert(!/contentType: 'image\/jpeg'/.test(uploadQueueSource), 'køen merker fortsatt alt som JPEG');
  assert(!/contentType: 'image\/jpeg'/.test(matchServiceSource), 'monitoropplasting merker fortsatt alt som JPEG');
});

test('IMG-02: treningsbilder komprimeres bare én gang', () => {
  for (const [name, src] of [['training-session-service', trainingServiceSource], ['TrainingDetail', trainingDetailSource]]) {
    assert(src.includes('compressImage('), `${name}: compressImage mangler`);
    assert(!src.includes('toBlob(') && !src.includes('convertFileToJpeg'), `${name}: ekstra omkoding finnes`);
  }
});

test('IMG-02/03: stevnebilder komprimeres én gang og får filendelse etter innhold', () => {
  for (const [name, src] of [['HoldImageUpload', holdImageUploadSource], ['MatchActive', matchActiveSource]]) {
    assert(src.includes('compressImage(') && src.includes('uploadTypeOf('), `${name}: komprimering/typekontroll mangler`);
    assert(!src.includes('toBlob(') && !src.includes('convertToJpeg'), `${name}: ekstra omkoding finnes`);
    assert(!/_\$\{Date\.now\(\)\}\.jpg`|\$\{timestamp\}\.jpg`/.test(src), `${name}: fast .jpg-endelse`);
  }
});

void (async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`PASS  ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} bestått`);
  if (failed) process.exit(1);
})();
