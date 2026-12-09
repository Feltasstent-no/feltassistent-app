import { applyDevHtml, DEV_ROBOTS_TXT, resolveAppEnv } from './app-env';

/* Environment marking: only an explicit VITE_APP_ENV=dev gives a DEV build. */

const tests: [string, () => void][] = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const HTML = `<head>
    <title>Feltassistent</title>
    <link rel="manifest" href="/manifest.json" />
    <meta name="apple-mobile-web-app-title" content="Feltassistent" />
    <meta property="og:title" content="Feltassistent" />
</head>`;

test('milj\u00f8: kun eksplisitt "dev" gir DEV, alt annet er produksjon', () => {
  assert(resolveAppEnv('dev') === 'dev' && resolveAppEnv(' DEV ') === 'dev', 'dev');
  for (const v of [undefined, '', 'prod', 'development', 'true', 'feltassistent-dev.bolt.host']) {
    assert(resolveAppEnv(v) === 'prod', `"${v}" skal v\u00e6re prod`);
  }
});
test('milj\u00f8: DEV-html f\u00e5r DEV-navn, eget manifest og noindex', () => {
  const out = applyDevHtml(HTML);
  assert(out.includes('<title>Feltassistent DEV</title>'), 'tittel');
  assert(out.includes('<meta name="robots" content="noindex, nofollow" />'), 'noindex');
  assert(out.includes('href="/manifest.dev.json"') && !out.includes('href="/manifest.json"'), 'manifest');
  assert(out.includes('content="FA DEV"') && out.includes('og:title" content="Feltassistent DEV"'), 'navn');
});
test('milj\u00f8: robots.txt for DEV stenger alt', () => {
  assert(DEV_ROBOTS_TXT === 'User-agent: *\nDisallow: /\n', DEV_ROBOTS_TXT);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : String(e)}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} bestått`);
if (failed) process.exit(1);
