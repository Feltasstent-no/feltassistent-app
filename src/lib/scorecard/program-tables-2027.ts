/*
 * Programme tables from Skytterboka 2027, revision 1, valid from 2026-10-01, transcribed as supplied by the owner.
 * Series keep the printed notation; "–" (no final) is null. PDF page = printed page + 5.
 */

export interface TableRow {
  /** Class as printed in the table. */
  label: string;
  /** shooter_classes codes. V75 maps to the existing code veteran_73. */
  classes: string[];
  series: [string, string, string, string];
  final: string | null;
}

export interface ProgramTable {
  key: 'innendors-alt1' | 'innendors-alt2' | 'bane-100' | 'bane-200-300';
  tableId: string;
  title: string;
  printedPage: number;
  distances: number[];
  rows: TableRow[];
}

const row = (label: string, classes: string[], series: TableRow['series'], final: string | null): TableRow => ({ label, classes, series, final });

const KL1 = ['klasse_1'];
const KL2 = ['klasse_2'];
const ORDINARY_L: TableRow['series'] = ['5L', '5L', '5L', '10L'];
const KNEE_PRONE: TableRow['series'] = ['5L', '5K', '5L', '6K+4L'];
const THREE_POS: TableRow['series'] = ['5L', '5S', '5K', '3S+3K+4L'];
const JEGER: TableRow['series'] = ['3L', '3L', '3L', '6L'];

export const TABLES_2027: ProgramTable[] = [
  {
    key: 'innendors-alt1', tableId: '11.130', title: 'Innendørs 15 m – alternativ 1', printedPage: 122, distances: [15],
    rows: [
      row('Klasse 1', KL1, ORDINARY_L, '10L'),
      row('Klasse 2', KL2, KNEE_PRONE, '10L'),
      row('Klasse 3', ['klasse_3'], THREE_POS, '10L'),
      row('Klasse 4', ['klasse_4'], THREE_POS, '10L'),
      row('Klasse 5', ['klasse_5'], THREE_POS, '10L'),
      row('V55', ['veteran_55'], KNEE_PRONE, '10L'),
      row('Åpen', ['aapen_klasse'], ['5V', '5V', '5V', '10V'], null),
      row('Kikkert', ['kikkertklassen'], ORDINARY_L, '10L'),
      row('NU', ['nybegynner_ung'], ORDINARY_L, null),
      row('R', ['rekrutt'], ORDINARY_L, '10L'),
      row('ER', ['eldre_rekrutt'], ORDINARY_L, '10L'),
      row('J', ['junior'], KNEE_PRONE, '10L'),
      row('EJ', ['eldre_junior'], THREE_POS, '10L'),
      row('SK1', ['skytterklasse_1'], ORDINARY_L, null),
      row('SK2', ['skytterklasse_2'], KNEE_PRONE, null),
      row('Jeger', ['jegerklassen'], JEGER, null),
      row('V65', ['veteran_65'], ORDINARY_L, '10L'),
      row('V75', ['veteran_73'], ORDINARY_L, '10L'),
    ],
  },
  {
    key: 'innendors-alt2', tableId: '11.130', title: 'Innendørs 15 m – alternativ 2', printedPage: 123, distances: [15],
    rows: [
      row('Klasse 1', KL1, ['5L', '5L', '5L', '5L+5L'], '10L'),
      row('Klasse 2', KL2, ['5L', '5K', '5L', '5K+5L'], '10L'),
      row('Klasse 3', ['klasse_3'], ['5K', '5S', '5K', '5S+5K'], '10L'),
      row('Klasse 4', ['klasse_4'], ['5K', '5S', '5K', '5S+5K'], '10L'),
      row('Klasse 5', ['klasse_5'], ['5K', '5S', '5K', '5S+5K'], '10L'),
      row('V55', ['veteran_55'], ['5L', '5K', '5L', '5K+5L'], '10L'),
      row('Åpen', ['aapen_klasse'], ['5V', '5V', '5V', '5+5V'], null),
      row('Kikkert', ['kikkertklassen'], ['5L', '5L', '5L', '5L+5L'], '10L'),
      row('NU', ['nybegynner_ung'], ['5L', '5L', '5L', '5L+5L'], null),
      row('R', ['rekrutt'], ['5L', '5L', '5L', '5L+5L'], '10L'),
      row('ER', ['eldre_rekrutt'], ['5L', '5L', '5L', '5L+5L'], '10L'),
      row('J', ['junior'], ['5L', '5K', '5L', '5K+5L'], '10L'),
      row('EJ', ['eldre_junior'], ['5K', '5S', '5K', '5S+5K'], '10L'),
      row('SK1', ['skytterklasse_1'], ['5L', '5L', '5L', '5L+5L'], null),
      row('SK2', ['skytterklasse_2'], ['5L', '5K', '5L', '5K+5L'], null),
      row('Jeger', ['jegerklassen'], ['3L', '3L', '3L', '3L+3L'], null),
      row('V65', ['veteran_65'], ['5L', '5L', '5L', '5L+5L'], '10L'),
      row('V75', ['veteran_73'], ['5L', '5L', '5L', '5L+5L'], '10L'),
    ],
  },
  {
    key: 'bane-100', tableId: '11.110.b', title: 'Bane 100 m', printedPage: 118, distances: [100],
    rows: [
      row('NU', ['nybegynner_ung'], ORDINARY_L, null),
      row('R', ['rekrutt'], ORDINARY_L, '10L'),
      row('ER', ['eldre_rekrutt'], ORDINARY_L, '10L'),
      row('J', ['junior'], KNEE_PRONE, '10L'),
      row('EJ', ['eldre_junior'], THREE_POS, '10L'),
      row('SK1', ['skytterklasse_1'], ORDINARY_L, null),
      row('SK2', ['skytterklasse_2'], KNEE_PRONE, null),
      row('Jeger', ['jegerklassen'], JEGER, null),
      row('V65', ['veteran_65'], ORDINARY_L, '10L'),
      row('V75', ['veteran_73'], ORDINARY_L, '10L'),
    ],
  },
  {
    key: 'bane-200-300', tableId: '11.110.a', title: 'Bane 200 og 300 m', printedPage: 117, distances: [200, 300],
    rows: [
      row('Klasse 1', KL1, ORDINARY_L, '10L'),
      row('Klasse 2', KL2, KNEE_PRONE, '10L'),
      row('Klasse 3', ['klasse_3'], THREE_POS, '10L'),
      row('Klasse 4', ['klasse_4'], THREE_POS, '10L'),
      row('Klasse 5', ['klasse_5'], THREE_POS, '10L'),
      row('V55', ['veteran_55'], KNEE_PRONE, '10L'),
      row('Åpen', ['aapen_klasse'], ['5V', '5V', '5V', '10V'], null),
      row('HK416', ['hk416_alle'], ORDINARY_L, '10L'),
      row('Kikkert', ['kikkertklassen'], ORDINARY_L, '10L'),
    ],
  },
];

export type SegmentPosition = 'L' | 'K' | 'S' | 'V';

export interface Segment {
  shots: number;
  position: SegmentPosition;
}

/** "6K+4L" -> 6 K, 4 L. A count without a letter takes the next letter ("5+5V" -> 5 V, 5 V). */
export function parseSegments(notation: string): Segment[] {
  const parts = notation.replace(/\s+/g, '').split('+').map((p) => p.match(/^(\d+)([LKSV])?$/i));
  if (parts.some((m) => !m)) return [];
  const out: Segment[] = [];
  for (let i = parts.length - 1, next: SegmentPosition | null = null; i >= 0; i--) {
    const m = parts[i]!;
    const pos: SegmentPosition | null = (m[2]?.toUpperCase() as SegmentPosition | undefined) ?? next;
    if (!pos) return [];
    next = pos;
    out.unshift({ shots: Number(m[1]), position: pos });
  }
  return out;
}

export const segmentShots = (notation: string) => parseSegments(notation).reduce((a, s) => a + s.shots, 0);

/** Positions covering shots [from, to) of a series, merged per position, e.g. range 0–6 of "6K+4L" -> "6K". */
export function segmentsInRange(notation: string, from: number, to: number): Segment[] {
  const out: Segment[] = [];
  let offset = 0;
  for (const s of parseSegments(notation)) {
    const a = Math.max(from, offset);
    const b = Math.min(to, offset + s.shots);
    if (b > a) {
      const last = out[out.length - 1];
      if (last && last.position === s.position) last.shots += b - a;
      else out.push({ shots: b - a, position: s.position });
    }
    offset += s.shots;
  }
  return out;
}

export const formatSegments = (segments: Segment[]) => segments.map((s) => `${s.shots}${s.position}`).join('+');
