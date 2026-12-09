import * as checkout from '../../supabase/functions/create-checkout-session/return-origin';
import * as portal from '../../supabase/functions/create-customer-portal-session/return-origin';

/* Stripe return addresses: exact per-environment allowlist, no fallback to another environment. */

const tests: [string, () => void][] = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const DEV = 'https://feltassistent-dev.bolt.host';
const PROD = 'https://app.feltassistent.no';

for (const [label, m] of [['checkout', checkout], ['portal', portal]] as const) {
  test(`${label}: uten miljøinnstilling er kun DEV godkjent`, () => {
    const allowed = m.parseAllowedOrigins(undefined);
    assert(allowed.length === 1 && allowed[0] === DEV, JSON.stringify(allowed));
    assert(m.resolveReturnOrigin(DEV, allowed) === DEV, 'dev');
    assert(m.resolveReturnOrigin(PROD, allowed) === null, 'DEV skal ikke godta PROD');
    assert(m.parseAllowedOrigins('  ').length === 1, 'tom verdi = DEV');
  });

  test(`${label}: PROD-liste godtar kun app.feltassistent.no`, () => {
    const allowed = m.parseAllowedOrigins(PROD);
    assert(m.resolveReturnOrigin(PROD, allowed) === PROD, 'prod');
    assert(m.resolveReturnOrigin(DEV, allowed) === null, 'PROD skal ikke godta DEV');
    assert(m.resolveReturnOrigin('https://feltassistent.no', allowed) === null, 'landingsside');
  });

  test(`${label}: ugyldige og fremmede adresser avvises uten fallback`, () => {
    const allowed = m.parseAllowedOrigins(`${DEV},${PROD}`);
    for (const bad of [
      null,
      '',
      'null',
      'https://feltassistent.app',
      'https://evil.bolt.host',
      'https://feltassistent-dev.bolt.host.evil.com',
      'https://evil-feltassistent-dev.bolt.host',
      'https://x.vercel.app',
      'http://feltassistent-dev.bolt.host',
      'https://app.feltassistent.no:8443',
      'https://user:pw@app.feltassistent.no',
      'https://app.feltassistent.no/profile',
      'javascript:alert(1)',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]) {
      assert(m.resolveReturnOrigin(bad, allowed) === null, `skulle avvist ${bad}`);
    }
    assert(m.resolveReturnOrigin('HTTPS://APP.FELTASSISTENT.NO', allowed) === null, 'ikke normalisert header avvises');
  });

  test(`${label}: miljøliste ignorerer ugyldige oppføringer og kan inkludere localhost eksplisitt`, () => {
    const allowed = m.parseAllowedOrigins(' https://app.feltassistent.no , *.vercel.app, http://evil.com, http://localhost:5173 ');
    assert(JSON.stringify(allowed) === JSON.stringify([PROD, 'http://localhost:5173']), JSON.stringify(allowed));
    assert(m.resolveReturnOrigin('http://localhost:5173', allowed) === 'http://localhost:5173', 'localhost');
    assert(m.resolveReturnOrigin('http://localhost:3000', allowed) === null, 'annen port');
  });
}

test('checkout og portal har identisk regelverk', () => {
  assert(JSON.stringify(checkout.DEV_RETURN_ORIGINS) === JSON.stringify(portal.DEV_RETURN_ORIGINS), 'dev-liste');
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
