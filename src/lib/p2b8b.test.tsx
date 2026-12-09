import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { LiveProviderDialog } from '../components/stevneportal/LiveProviderDialog';
import { StevneportalTile } from '../components/stevneportal/StevneportalTile';
import { EXTERNAL_LINK_PROPS, LIVE_PROVIDERS, MITT_DFS, RESULTATER, STEVNEINFO } from './stevneportal-links';
import matchHomeSource from '../pages/MatchHome.tsx?raw';
import layoutSource from '../components/Layout.tsx?raw';
import appSource from '../App.tsx?raw';

/*
 * P3-A.1 milepæl B: dashboard og Stevneportal. «logikk» leser konfigurasjon og kildetekst, «statisk markup» rendrer
 * til statisk HTML. Ingen nettleser, database eller nettverk; lenkene er kontrollert separat.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function ok(cond: boolean, label: string) {
  if (!cond) throw new Error(label);
}

const ALL_LINKS = [STEVNEINFO, RESULTATER, MITT_DFS, ...LIVE_PROVIDERS];

test('logikk: dashboardets rekkefølge', () => {
  const markers = [
    '<CompetitionStatsSection',
    '<ActiveSetupSelector',
    '<StevneportalTile',
    '>Start Feltstevne<',
    '>Start banestevne<',
    '>AI-Resultatimport<',
    '>Feltklokke<',
    '>Kneppassistent<',
    '>Treningslogg<',
    '>Skudd & ammo<',
    '>Historikk<',
    '>Fokusområder<',
  ];
  const positions = markers.map((m) => matchHomeSource.indexOf(m));
  positions.forEach((p, i) => ok(p >= 0, `${markers[i]} finnes`));
  positions.slice(1).forEach((p, i) => ok(p > positions[i], `${markers[i + 1]} kommer etter ${markers[i]}`));
});

test('logikk: bunnmenyen er uendret', () => {
  const paths = [...layoutSource.matchAll(/\{ path: '([^']+)', icon: \w+, label: '([^']+)'/g)].map((m) => `${m[1]} ${m[2]}`);
  eq(paths, ['/match Hjem', '/training Trening', '/shot-assistant Knepp', '/ballistics Ballistikk', '/click-tables Knepptabell', '/weapons Våpen', '/field-clock Klokke', '/profile Profil', '/admin Admin']);
  ok(!layoutSource.includes('stevneportal'), 'Stevneportal ikke i bunnmenyen');
});

test('logikk: sentrale lenker har riktige adresser', () => {
  eq(STEVNEINFO.url, 'https://mittdfs.no/pamelding/');
  eq(RESULTATER.url, 'https://mittdfs.no/resultater/');
  eq(MITT_DFS.url, 'https://mittdfs.no/');
  eq(LIVE_PROVIDERS.map((p) => [p.title, p.url]), [
    ['Kongsberg Live – W5 WinGPS Cloud', 'https://live.kongsbergtargets.com/'],
    ['Megalink Live – LiveArena', 'https://live.megalink.no/'],
  ]);
});

test('logikk: lenkene er rene https-adresser uten nøkler eller innlogging', () => {
  ALL_LINKS.forEach((l) => {
    const u = new URL(l.url);
    eq([u.protocol, u.search, u.hash, u.username, u.password], ['https:', '', '', '', ''], l.id);
  });
  eq(new Set(ALL_LINKS.map((l) => l.id)).size, ALL_LINKS.length, 'unike id-er');
});

test('logikk: eksterne lenker åpnes i nettleseren, ikke innebygd', () => {
  eq(EXTERNAL_LINK_PROPS, { target: '_blank', rel: 'noopener noreferrer' });
  ok(!/<iframe/i.test(matchHomeSource), 'ingen iframe');
  ok(appSource.includes('path="/stevneportal"'), 'egen side');
});

test('statisk markup: Stevneportal-flisen har tittel, undertekst og tre snarveier', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <StevneportalTile />
    </MemoryRouter>,
  );
  ['Stevneportal', 'Påmelding, livevisning og resultater', 'Stevneinfo', 'Livevisning', 'Resultater'].forEach((t) => ok(html.includes(t), t));
  ok(html.includes(`href="${STEVNEINFO.url}"`) && html.includes(`href="${RESULTATER.url}"`), 'snarveier');
  ok(html.includes('bg-blue-50') && html.includes('bg-blue-600'), 'blå flis');
  ok(!/<iframe/i.test(html), 'ingen iframe');
  eq((html.match(/target="_blank" rel="noopener noreferrer"/g) ?? []).length, 2, 'eksterne snarveier');
});

test('statisk markup: livevisning lar brukeren velge leverandør', () => {
  const html = renderToStaticMarkup(<LiveProviderDialog onClose={() => undefined} />);
  LIVE_PROVIDERS.forEach((p) => {
    ok(html.includes(p.title), p.title);
    ok(html.includes(`href="${p.url}"`), p.url);
  });
  ok(html.includes('role="dialog"'), 'dialog');
  eq((html.match(/target="_blank" rel="noopener noreferrer"/g) ?? []).length, LIVE_PROVIDERS.length);
});

let failed = 0;
for (const c of cases) {
  try {
    c.run();
    console.log(`[PASS] ${c.name}`);
  } catch (e) {
    failed += 1;
    console.log(`[FAIL] ${c.name}: ${(e as Error).message}`);
  }
}
console.log(`Total: ${cases.length} | Passed: ${cases.length - failed} | Failed: ${failed}`);
if (failed > 0) process.exitCode = 1;
