/*
 * Anonymised entry-list document with the structure of the documented Mitt DFS page (Haustminiatyr 2026).
 * Event, organizer, days, times and slot counts mirror the sample; every shooter name is invented.
 * Used by the tests and the admin lab. Contains a script and a VIEWSTATE field on purpose: neither may be read.
 */

export const SYNTHETIC_SOURCE_URL = 'https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/pamelding/?eventId=262976&arrType=STEVNE&type=3';

export const SYNTHETIC_PROFILE = { fullName: 'Kari Testdal', club: 'Sykkylven og Stranda Skyttarlag', className: '3', dfsShooterId: null };

const DAYS = [
  ['1', 'Innendørs', '02.11.2026', 'Måndag'],
  ['1', 'Innendørs', '04.11.2026', 'Onsdag'],
  ['1', 'Innendørs', '05.11.2026', 'Torsdag'],
  ['1', 'Innendørs', '07.11.2026', 'Laurdag'],
];

const TIMES = ['10:00', '10:45', '11:30', '12:15', '13:00', '13:45', '14:30', '15:15'];
const FILLED = [6, 0, 0, 4, 0, 6, 2, 6];
const SLOTS_PER_RELAY = 6;

interface SyntheticShooter {
  name: string;
  info: string;
}

function shooterFor(relay: number, slot: number): SyntheticShooter {
  if (relay === 3 && slot === 1) return { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, ${SYNTHETIC_PROFILE.className}` };
  if (relay === 0 && slot === 2) return { name: 'Åse Ørnes-Bø', info: 'Øvre Ærbygd Skyttarlag, V55' };
  return { name: `Testskyttar ${relay + 1}-${slot + 1}`, info: `Testbygd Skyttarlag, ${(slot % 5) + 1}` };
}

export interface SyntheticOptions {
  selectedIndex?: number;
  times?: string[];
  filled?: number[];
  /** Overrides for single slots, keyed "relayIndex-slotIndex". */
  overrides?: Record<string, SyntheticShooter | null>;
  headerPrefix?: (relayIndex: number) => string;
  days?: string[][];
  slotsPerRelay?: number;
  eventId?: string;
  eventName?: string;
  pageTitle?: string;
  organizerHtml?: string;
  shooter?: (relayIndex: number, slotIndex: number) => SyntheticShooter;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildSyntheticEntryListHtml(opts: SyntheticOptions = {}): string {
  const selected = opts.selectedIndex ?? 3;
  const times = opts.times ?? TIMES;
  const filled = opts.filled ?? FILLED;
  const days = opts.days ?? DAYS;
  const slotsPerRelay = opts.slotsPerRelay ?? SLOTS_PER_RELAY;
  const eventId = opts.eventId ?? '262976';
  const makeShooter = opts.shooter ?? shooterFor;
  const organizerHtml = opts.organizerHtml ?? `Sykkylven og Stranda Skyttarlag <a href="/hovedside/aktuelt-na/arrangementskalender/stevneinformasjon/?eventId=${eventId}">Stevneinformasjon</a>`;
  const options = days.map(
    ([id, ex, date, weekday], i) => `<option value="${id};${ex};${date} 00.00.00"${i === selected ? ' selected="selected"' : ''}>${weekday} ${date} - ${ex}</option>`,
  ).join('');
  const relays = times
    .map((time, r) => {
      const rows = Array.from({ length: slotsPerRelay }, (_, s) => {
        const key = `${r}-${s}`;
        const shooter = key in (opts.overrides ?? {}) ? opts.overrides![key] : s < (filled[r] ?? 0) ? makeShooter(r, s) : null;
        const body = shooter ? `<p class="attendantName">${esc(shooter.name)}</p><p class="attendantInfo">${esc(shooter.info)}</p>` : '&nbsp;';
        return `<tr><td class="tight">${s + 1}</td><td>${body}</td></tr>`;
      }).join('');
      const prefix = opts.headerPrefix ? opts.headerPrefix(r) : 'Kl.';
      return `<tr class="header"><th colspan="2">${prefix} ${time}</th></tr><tr><td><table class="attendant">${rows}</table></td></tr>`;
    })
    .join('');
  return `<!DOCTYPE html><html lang="nb"><head><title>${esc(opts.pageTitle ?? 'Påmelding')}</title><script>globalThis.__dfsScriptRan = true;</script></head>
<body><form method="post" action="./?eventId=${eventId}&amp;arrType=STEVNE&amp;type=${selected}">
<input type="hidden" name="__VIEWSTATE" value="SYNTETISK-VIEWSTATE-SKAL-ALDRI-LESES" />
<h1>${esc(opts.eventName ?? 'Haustminiatyr 2026 Ikornnes')}</h1>
<h2>${organizerHtml}</h2>
<div class="dayExercise"><select name="day">${options}</select></div>
<img src="x" onerror="globalThis.__dfsScriptRan = true" alt="" />
<table class="attendants">${relays}</table>
</form></body></html>`;
}
