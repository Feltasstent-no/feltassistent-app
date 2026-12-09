export function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const t = value.normalize('NFC').replace(/[\s\u00a0\u200b]+/g, ' ').trim();
  return t ? t : null;
}

/** Case-, whitespace- and Unicode-insensitive form used only for comparisons. */
export function normalizeName(value: string | null | undefined): string {
  return (cleanText(value) ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('nb-NO')
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Same person tokens regardless of order ("Nordmann Ola" = "Ola Nordmann"). */
export function nameTokensKey(value: string | null | undefined): string {
  return normalizeName(value).split(' ').filter(Boolean).sort().join(' ');
}

const CLUB_SUFFIX = /\b(skytterlag|skyttarlag|skyttarlaget|skytterlaget|skl|sl)\b/g;

export function normalizeClub(value: string | null | undefined): string {
  return normalizeName(value).replace(CLUB_SUFFIX, ' ').replace(/\s+/g, ' ').trim();
}

/** "07.11.2026" or "07.11.2026 00.00.00" → "2026-11-07"; anything else → null. */
export function parseNorwegianDate(value: string | null | undefined): string | null {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\b/.exec(value ?? '');
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** First clock time in a header such as "Kl. 10:00" → "10:00". Dates like 07.11.2026 are not times. */
export function parseClockTime(value: string | null | undefined): string | null {
  const text = value ?? '';
  const m = /(?:^|[^\d.:])(\d{1,2})[:.](\d{2})(?![\d.:]|\.\d)/.exec(text);
  if (!m) return null;
  const [h, min] = [Number(m[1]), Number(m[2])];
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** "Lag 3" in a header → 3. Absent → null; a relay number is never derived from position. */
export function parseOfficialRelayNumber(value: string | null | undefined): number | null {
  const m = /\blag\s*(?:nr\.?\s*)?(\d{1,3})\b/i.exec(value ?? '');
  return m ? Number(m[1]) : null;
}

export const KNOWN_DFS_CLASSES = ['1', '2', '3', '4', '5', 'R', 'ER', 'J', 'EJ', 'NU', 'NV', 'SK1', 'SK2', 'V55', 'V65', 'V73', 'V75'] as const;

export function isKnownDfsClass(value: string | null): boolean {
  return !!value && (KNOWN_DFS_CLASSES as readonly string[]).includes(value.toUpperCase());
}

const CLASS_TOKEN = /^[A-ZÆØÅ0-9]{1,4}$/;

/**
 * "Klubb - 2 (M)" / "Klubb, V55" / "Klubb (ER)" → club and class. A trailing (M)/(K) is gender and is dropped,
 * never returned. Unknown class tokens are returned raw; callers report them with isKnownDfsClass.
 */
export function splitClubAndClass(value: string | null | undefined): { club: string | null; className: string | null } {
  let text = cleanText(value);
  if (!text) return { club: null, className: null };
  text = cleanText(text.replace(/\s*\((?:M|K)\)\s*$/i, ''));
  if (!text) return { club: null, className: null };
  const paren = /^(.+?)\s*\(([^()]{1,4})\)$/.exec(text);
  if (paren && CLASS_TOKEN.test(paren[2].trim())) return { club: cleanText(paren[1]), className: paren[2].trim() };
  for (const sep of [', ', ',', ' - ', ' – ', ' / ', ' | ']) {
    const i = text.lastIndexOf(sep);
    if (i > 0) {
      const tail = text.slice(i + sep.length).trim();
      if (CLASS_TOKEN.test(tail)) return { club: cleanText(text.slice(0, i)), className: tail };
    }
  }
  return { club: text, className: null };
}

export const DFS_BASE_URL = 'https://www.mittdfs.no';
const DFS_SOURCE_HOSTS = new Set(['mittdfs.no', 'www.mittdfs.no']);

export function isDfsSourceUrl(value: string | null): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && DFS_SOURCE_HOSTS.has(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Resolves a DFS-page link against the given DFS source (or the approved DFS base) and keeps only https links on DFS hosts. Never fetched. */
export function resolveDfsUrl(value: string | null | undefined, base: string | null = null): string | null {
  const resolved = safeHttpUrl(value, isDfsSourceUrl(base) ? base : DFS_BASE_URL);
  return isDfsSourceUrl(resolved) ? resolved : null;
}

export function safeHttpUrl(value: string | null | undefined, base: string | null): string | null {
  const raw = cleanText(value);
  if (!raw) return null;
  try {
    const url = base ? new URL(raw, base) : new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
