/*
 * Synthetic Mitt DFS arrangementskalender built from the structure described in the P3-A.3 spec (table.dfsTable,
 * caption, tr.dfsTableHeader, td.commandControls, data-eventId, tr.eventCanceled). Event ids, names and entry
 * counts are the spec's public reference values; date ranges follow the real calendar (P3-A.4 §9) written in varied
 * formats; organizers, deadlines and links are invented.
 * Not a real document and no shooter names.
 */

export interface SyntheticCalendarRow {
  id: string;
  date: string;
  name: string;
  organizer: string;
  type: string;
  deadline: string;
  count: number;
  /** Raw cell markup instead of the escaped date text (start and end in separate elements). */
  dateHtml?: string;
  live?: string;
  map?: string;
  canceled?: boolean;
}

export const SYNTHETIC_CALENDAR_ROWS: { caption: string; rows: SyntheticCalendarRow[] }[] = [
  {
    caption: 'November 2026',
    rows: [
      { id: '254547', date: '07.11', name: 'Fiskå Hauststemne', organizer: 'Testlag Søre', type: 'Bane', deadline: '04.11 kl. 23:59', count: 47 },
      { id: '254548', date: '14.11', name: '15m haustminiatyr, Syvde', organizer: 'Testlag Syvde', type: 'Miniatyr', deadline: '11.11', count: 5 },
    ],
  },
  {
    caption: 'Desember 2026',
    rows: [
      { id: '263875', date: '05.12', name: 'Finale Nordmør Open 2026', organizer: 'Testlag Nordmør', type: 'Miniatyr', deadline: '02.12 kl. 20:00', count: 101, live: 'https://live.example.no/nordmor' },
      { id: '263629', date: '12.12 - 13.12', name: 'Desemberstevne 2026', organizer: 'Testlag Romsdal', type: 'Miniatyr', deadline: '09.12', count: 118, map: 'https://maps.google.com/?q=62.7372,7.1607' },
      { id: '262329', date: '27.12', name: 'Romjulstevnet Halsa', organizer: 'Testlag Halsa', type: 'Miniatyr', deadline: '22.12', count: 81 },
      { id: '263876', date: '28 - 29.12', name: 'Romjulscup 2026 Sykkylven', organizer: 'Sykkylven og Stranda Skyttarlag', type: 'Miniatyr', deadline: '23.12 kl. 12:00', count: 59 },
      { id: '263877', date: '28.12 - 29.12', name: 'Romjulscup 2026 Stranda', organizer: 'Sykkylven og Stranda Skyttarlag', type: 'Miniatyr', deadline: '24.12', count: 58, live: 'https://live.example.no/stranda', map: 'https://maps.google.com/?q=62.3087,6.9455' },
    ],
  },
  {
    caption: 'Januar 2027',
    rows: [
      { id: '263944', date: '02.01 - 03.01', dateHtml: '<span>02.01</span><br/><span>03.01</span>', name: 'Ertvågøystevnet', organizer: 'Testlag Ertvågøy', type: 'Miniatyr', deadline: '29.12 kl. 23:59', count: 60 },
      { id: '263945', date: 'lø 02.01 – sø 03.01', name: 'Årvågsfjordstevnet', organizer: 'Testlag Ertvågøy', type: 'Miniatyr', deadline: '30.12', count: 60 },
    ],
  },
];

export const SYNTHETIC_CANCELED_ROW: SyntheticCalendarRow = { id: '900001', date: '19.12', name: 'Avlyst teststevne', organizer: 'Testlag Romsdal', type: 'Bane', deadline: '15.12', count: 0, canceled: true };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function row(r: SyntheticCalendarRow): string {
  return `<tr class="${r.canceled ? 'eventCanceled' : ''}">
  <td>${r.dateHtml ?? esc(r.date)}</td>
  <td><a href="/hovedside/aktuelt-na/stevneinformasjon/?eventId=${r.id}">${esc(r.name)}</a></td>
  <td>${r.live ? `<a href="${esc(r.live)}">LIVE</a>` : ''}</td>
  <td>${r.map ? `<a href="${esc(r.map)}">Kart</a>` : ''}</td>
  <td>${esc(r.organizer)}</td>
  <td>${esc(r.type)}</td>
  <td>Testbeskrivelse</td>
  <td>${esc(r.deadline)}</td>
  <td class="commandControls"><a href="/hovedside/pamelding/?eventId=${r.id}&amp;type=0">Påmelding</a></td>
  <td><span class="eventRegistrationCountPopup" data-eventId="${r.id}">${r.count}</span></td>
</tr>`;
}

export function buildSyntheticCalendarHtml(options: { withCanceled?: boolean; extraRows?: SyntheticCalendarRow[]; script?: boolean } = {}): string {
  const tables = SYNTHETIC_CALENDAR_ROWS.map((month, i) => {
    const rows = [...month.rows, ...(i === 1 && options.withCanceled ? [SYNTHETIC_CANCELED_ROW] : []), ...(i === 1 ? options.extraRows ?? [] : [])];
    return `<table class="dfsTable"><caption>${month.caption}</caption>
<tr class="dfsTableHeader"><th>Dato</th><th>Stevne</th><th>LIVE</th><th>Kart</th><th>Skytterlag</th><th>Type</th><th>Beskrivelse</th><th>Frist</th><th>Påmelding</th><th>Ant.</th></tr>
${rows.map(row).join('\n')}
</table>`;
  }).join('\n');
  return `<!doctype html><html><head><title>Arrangementskalender (syntetisk)</title></head><body>
${options.script ? '<script>window.stolen = document.cookie</script>' : ''}
<select id="uxGunRegion"><option value="">Alle</option><option value="10042,10041,10043,10040">Mørekretsen</option><option value="10042">Nordmør</option><option value="10041">Romsdal</option><option value="10043">Sunnmør</option><option value="10040">Søre Sunnmøre</option></select>
<select id="uxGunTeam"><option value="">Alle</option><option value="10701">Sykkylven og Stranda</option><option value="10999">Testlag Romsdal</option></select>
${tables}
</body></html>`;
}
