/*
 * Synthetic two-day entry lists shaped like the Mitt DFS «Romjulscup 2026 Stranda» pages (event 263877).
 * Replaces the real startlists that are kept outside Git: day count, relay times, 9 targets per relay and
 * the number of entries per relay mirror the documented pages; every shooter name is invented.
 */
import { buildSyntheticEntryListHtml } from './synthetic-fixture';

const DAYS = [
  ['1', 'Innendørs', '28.12.2026', 'Måndag'],
  ['1', 'Innendørs', '29.12.2026', 'Tysdag'],
];
const TIMES = ['13:00', '13:35', '14:10', '14:45', '15:20'];
const CLUB = 'Sykkylven og Stranda Skyttarlag';
const CLASSES = ['3', '4', '5', 'V55', '2', 'R', 'J', '1', 'V65'];
const GENDERS = ['M', 'K'];

const shooter = (day: number) => (relay: number, slot: number) => ({
  name: `Testskyttar D${day + 1} ${relay + 1}-${slot + 1}`,
  info: `${slot % 3 === 0 ? CLUB : 'Testbygd Skyttarlag'} - ${CLASSES[(relay + slot) % CLASSES.length]} (${GENDERS[slot % 2]})`,
});

function stranda(day: number, filled: number[], overrides: Record<string, { name: string; info: string } | null>) {
  return buildSyntheticEntryListHtml({
    days: DAYS,
    selectedIndex: day,
    times: TIMES,
    filled,
    slotsPerRelay: 9,
    eventId: '263877',
    eventName: 'Romjulscup 2026 Stranda',
    pageTitle: 'Påmelding til Romjulscup 2026 Stranda (28 - tirsdag 29. desember 2026)',
    organizerHtml: `Arrangør: ${CLUB} <a href="../stevneinformasjon/?eventId=263877">Stevneinformasjon</a>`,
    shooter: shooter(day),
    overrides,
  });
}

/** Day 1 (28.12): 22 entries over 5 relays, the only 14:45 entry on target 4 in class 2. */
export const SYNTHETIC_STRANDA_DAY1_HTML = stranda(0, [9, 9, 3, 0, 0], {
  '3-3': { name: 'Testskyttar Romjul', info: `${CLUB} - 2 (M)` },
});

/** Day 2 (29.12): same event, different entries. */
export const SYNTHETIC_STRANDA_DAY2_HTML = stranda(1, [8, 6, 4, 2, 0], {});
