import type { ParsedShot } from './types';

/* "⊗" (U+2297, circled times) is how a physical Megalink monitor shows an inner ten. */
const INNER_SHORT = /^[*⊗]\.(\d)$/;
const INNER_LONG = /^[*⊗]10(?:\.(\d))?$/;
const INNER_BARE = /^[*⊗]$/;
const TEN_X = /^X(?:\.(\d))?$/;
const NUMERIC = /^(\d{1,2})(?:\.(\d))?$/;
const MISS = /^(M|0)$/;

function withDecimal(points: number, digit: string | undefined): number | null {
  return digit === undefined ? null : Math.round((points + Number(digit) / 10) * 10) / 10;
}

/**
 * Inner ten is decided by the "*" or "⊗" marker only, never by the decimal value:
 * "X.9" and "10.9" are ordinary tens even though their decimal is high. Other cross-like
 * symbols ("×", "✕", "⊕") are not inner-ten markers and stay invalid.
 */
export function parseShotNotation(raw: string): ParsedShot {
  const notation = raw.trim().toUpperCase().replace(',', '.');
  if (notation === '') return { ok: false, reason: 'empty' };

  let m = notation.match(INNER_SHORT) ?? notation.match(INNER_LONG);
  if (m) return { ok: true, points: 10, decimal: withDecimal(10, m[1]), isInnerTen: true };
  if (INNER_BARE.test(notation)) return { ok: true, points: 10, decimal: null, isInnerTen: true };

  m = notation.match(TEN_X);
  if (m) return { ok: true, points: 10, decimal: withDecimal(10, m[1]), isInnerTen: false };

  if (MISS.test(notation)) return { ok: true, points: 0, decimal: notation === 'M' ? null : 0, isInnerTen: false };

  m = notation.match(NUMERIC);
  if (m) {
    const points = Number(m[1]);
    if (points > 10) return { ok: false, reason: 'invalid' };
    return { ok: true, points, decimal: withDecimal(points, m[2]), isInnerTen: false };
  }

  return { ok: false, reason: 'invalid' };
}
