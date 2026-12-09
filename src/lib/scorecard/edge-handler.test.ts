import {
  MAX_BODY_BYTES,
  OPENAI_URL,
  SCORECARD_SCHEMA,
  SCORECARD_SCHEMA_V2,
  SCORECARD_SCHEMA_V3,
  buildOpenAiRequest,
  buildUsage,
  createScorecardHandler,
  parsePricing,
  PROMPT_VERSIONS,
  USER_DEFAULT_MODEL,
  USER_PROMPT_VERSION,
  LEGACY_USER_PROMPT_VERSION,
  userDailyLimit,
  type HandlerDeps,
} from '../../../supabase/functions/scorecard-analyze/handler';
import { parseAnalyzeEnvelope } from './ai-contract';

const PRICING = '{"gpt-6.1-terra":{"input":1.00,"cachedInput":0.05,"output":5.00}}';
const FULL_PRICING =
  '{"gpt-6-luna":{"input":0.10,"cachedInput":0.01,"output":0.50},"gpt-6.1-terra":{"input":1.00,"cachedInput":0.05,"output":5.00},"gpt-6.2-sol":{"input":2.00,"cachedInput":0.10,"output":10.00},"gpt-6.2-astra":{"input":8.00,"cachedInput":0.40,"output":40.00}}';
const ADMIN = 'Bearer admin';
const USER = 'Bearer user';

const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4));
const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4));

const VALID_READING = {
  schemaVersion: 1,
  vendor: 'megalink',
  metadata: {
    shooterName: null, date: null, eventType: null, eventName: null, organizer: null,
    shooterClass: null, program: null, distanceMeters: 15, position: 'prone',
  },
  series: [
    {
      label: 'Serie 1', kind: 'counting', expectedShotCount: 2, reportedSum: 20, reportedInnerTens: 1,
      shots: [
        { notation: '*', direction: null, confidence: 0.9, uncertain: false },
        { notation: '10', direction: null, confidence: 0.8, uncertain: false },
      ],
    },
  ],
  reportedTotal: 20,
  reportedInnerTens: 1,
  warnings: [],
};

const USAGE = {
  input_tokens: 2000,
  input_tokens_details: { cached_tokens: 500 },
  output_tokens: 3000,
  output_tokens_details: { reasoning_tokens: 2500 },
  total_tokens: 5000,
};

function openAiBody(over: Record<string, unknown> = {}) {
  return {
    status: 'completed',
    usage: USAGE,
    output: [
      { type: 'reasoning', summary: [] },
      { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(VALID_READING) }] },
    ],
    ...over,
  };
}

interface Harness {
  handle: (req: Request) => Promise<Response>;
  fetchCalls: { url: string; body: Record<string, unknown> }[];
  authCalls: number;
  reserveCalls: { userId: string; mode: string; model: string; promptVersion: string; limit: number; global: number; globalUsd: number }[];
  costCalls: { id: string; cost: number }[];
}

function harness(opts: {
  env?: Record<string, string | undefined>;
  respond?: (signal: AbortSignal | undefined) => Promise<Response>;
  adminThrows?: boolean;
  timeoutMs?: number;
  flag?: boolean;
  flagThrows?: boolean;
  quotaLeft?: number;
  reserveThrows?: boolean;
  allowed?: boolean;
  allowedThrows?: boolean;
  reserveReason?: string;
} = {}): Harness {
  const env = { SCORECARD_LAB_ENABLED: 'true', OPENAI_API_KEY: 'sk-test', SCORECARD_MODEL_PRICING: PRICING, ...opts.env };
  const h: Harness = { handle: async () => new Response(), fetchCalls: [], authCalls: 0, reserveCalls: [], costCalls: [] };
  let quotaLeft = opts.quotaLeft ?? 5;
  const deps: HandlerDeps = {
    env: (name) => env[name as keyof typeof env],
    fetch: (async (url: string, init: RequestInit) => {
      h.fetchCalls.push({ url, body: JSON.parse(String(init.body)) });
      if (opts.respond) return opts.respond(init.signal ?? undefined);
      return new Response(JSON.stringify(openAiBody()), { status: 200 });
    }) as typeof fetch,
    authenticate: async (header) => {
      h.authCalls++;
      if (header === ADMIN) return { userId: 'a' };
      if (header === USER) return { userId: 'u' };
      return null;
    },
    isAdmin: async (id) => {
      if (opts.adminThrows) throw new Error('db down');
      return id === 'a';
    },
    isFeatureEnabled: async (key) => {
      if (opts.flagThrows) throw new Error('db down');
      return key === 'scorecard_import' && (opts.flag ?? true);
    },
    isImportAllowed: async (id) => {
      if (opts.allowedThrows) throw new Error('db down');
      return id === 'u' && (opts.allowed ?? true);
    },
    reserveAnalysis: async (userId, model, promptVersion, limits) => {
      if (opts.reserveThrows) throw new Error('db down');
      h.reserveCalls.push({ userId, mode: 'user', model, promptVersion, limit: limits.user, global: limits.global, globalUsd: limits.globalUsd });
      if (opts.reserveReason) return { allowed: false, reason: opts.reserveReason };
      if (quotaLeft <= 0) return { allowed: false, reason: 'user_limit' };
      quotaLeft--;
      return { allowed: true, id: `r${h.reserveCalls.length}` };
    },
    recordAnalysisCost: async (id, cost) => {
      h.costCalls.push({ id, cost });
    },
    timeoutMs: opts.timeoutMs,
  };
  h.handle = createScorecardHandler(deps);
  return h;
}

function post(body: unknown, auth: string | null = ADMIN): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = auth;
  return new Request('http://local/scorecard-analyze', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const analyze = (over: Record<string, unknown> = {}) => ({ model: 'gpt-6.1-terra', mimeType: 'image/png', imageBase64: PNG, ...over });

async function expectStatus(res: Response, status: number, errorIncludes?: string) {
  const body = await res.json().catch(() => null);
  if (res.status !== status) throw new Error(`forventet ${status}, fikk ${res.status}: ${JSON.stringify(body)}`);
  if (res.headers.get('Access-Control-Allow-Origin') !== '*') throw new Error('mangler CORS');
  if (errorIncludes && !String(body?.error ?? '').includes(errorIncludes)) {
    throw new Error(`feilmelding "${body?.error}" mangler "${errorIncludes}"`);
  }
  return body;
}

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const tests: [string, () => Promise<void> | void][] = [];
const test = (name: string, fn: () => Promise<void> | void) => tests.push([name, fn]);

// --- Pricing ---
test('prisliste: eksakt JSON tolkes korrekt', () => {
  const p = parsePricing(PRICING);
  assert(p.size === 1, 'én modell');
  const t = p.get('gpt-6.1-terra');
  assert(t && t.input === 1 && t.cachedInput === 0.05 && t.output === 5, JSON.stringify(t));
});
test('prisliste: ugyldig JSON, tom og negative/ukjente verdier gir ingen modeller', () => {
  assert(parsePricing('{ugyldig').size === 0, 'ugyldig');
  assert(parsePricing(undefined).size === 0, 'tom');
  assert(parsePricing('[]').size === 0, 'array');
  assert(parsePricing('{"a":{"input":-1,"output":1}}').size === 0, 'negativ');
  assert(parsePricing('{"a":{"input":"1","output":1}}').size === 0, 'streng');
  assert(parsePricing('{"__proto__":{"input":1,"output":1}}').size === 0, 'proto');
});
test('prisliste: cachedInput mangler -> faller tilbake til input-pris', () => {
  assert(parsePricing('{"m":{"input":2,"output":3}}').get('m')?.cachedInput === 2, 'fallback');
});
test('prisliste: fire modeller fra leveransens JSON', () => {
  const p = parsePricing(FULL_PRICING);
  assert([...p.keys()].join() === 'gpt-6-luna,gpt-6.1-terra,gpt-6.2-sol,gpt-6.2-astra', [...p.keys()].join());
  assert(p.get('gpt-6.2-astra')?.output === 40 && p.get('gpt-6-luna')?.cachedInput === 0.01, 'priser');
});

// --- Usage / reasoning ---
test('kostnad: reasoning-tokens dobbeltberegnes ikke', () => {
  const u = buildUsage(USAGE, 'gpt-6.1-terra', parsePricing(PRICING).get('gpt-6.1-terra')!, 10);
  // (1500*1 + 500*0.05 + 3000*5) / 1e6
  assert(u.estimatedCostUsd === 0.016525, `kostnad ${u.estimatedCostUsd}`);
  assert(u.outputTokens === 3000 && u.reasoningTokens === 2500, 'tokens');
  assert(u.totalTokens === 5000, 'total');
});
test('kostnad: cached kan ikke overstige input, manglende felt gir 0', () => {
  const price = { input: 1, cachedInput: 0.05, output: 5 };
  const u = buildUsage({ input_tokens: 100, input_tokens_details: { cached_tokens: 999 } }, 'm', price, 0);
  assert(u.cachedInputTokens === 100 && u.outputTokens === 0, JSON.stringify(u));
  assert(buildUsage(null, 'm', price, 0).estimatedCostUsd === 0, 'null usage');
});

// --- Schema ---
function assertStrict(schema: Record<string, unknown>) {
  assert(schema.type === 'object', 'rot');
  const walk = (node: unknown, path: string) => {
    if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${path}[${i}]`));
    if (typeof node !== 'object' || node === null) return;
    const n = node as Record<string, unknown>;
    if (n.type === 'object') {
      assert(n.additionalProperties === false, `${path}: additionalProperties`);
      const keys = Object.keys(n.properties as object).sort().join();
      assert([...(n.required as string[])].sort().join() === keys, `${path}: required != properties`);
    }
    for (const forbidden of ['oneOf', 'allOf', 'not', 'if', 'patternProperties', 'default']) {
      assert(!(forbidden in n), `${path}: ${forbidden} støttes ikke`);
    }
    for (const [k, v] of Object.entries(n)) walk(v, `${path}.${k}`);
  };
  walk(schema, "$");
}
test('skjema: strict-regler (alle objekter lukket, alle felt påkrevd, rot er objekt)', () => {
  assertStrict(SCORECARD_SCHEMA);
});
test('skjema v2: strict-regler og v1 er uendret', () => {
  assertStrict(SCORECARD_SCHEMA_V2);
  assert(JSON.stringify(SCORECARD_SCHEMA.properties.schemaVersion) === '{"type":"integer","enum":[1]}', 'v1 versjon');
  assert(!('details' in SCORECARD_SCHEMA.properties), 'v1 uten details');
  assert(!SCORECARD_SCHEMA.properties.series.items.required.includes('positionText'), 'v1 uten positionText');
  assert(!('targetBox' in SCORECARD_SCHEMA.properties.series.items.properties), 'v1 uten targetBox');
  assert(SCORECARD_SCHEMA_V2.properties.series.items.required.includes('targetBox'), 'v2 med targetBox');
  assert(PROMPT_VERSIONS.v2.instructions.includes('targetBox'), 'v2-instruksjon beskriver utsnitt');
  assert(!PROMPT_VERSIONS.v1.instructions.includes('targetBox'), 'v1-instruksjon uendret');
});
test('skjema v3: strict-regler, kilde, paneler og skuddnummer; v2 uendret', () => {
  assertStrict(SCORECARD_SCHEMA_V3);
  assert(JSON.stringify(SCORECARD_SCHEMA_V3.properties.schemaVersion) === '{"type":"integer","enum":[3]}', 'v3 versjon');
  assert(SCORECARD_SCHEMA_V3.properties.sourceId.enum.includes('kongsberg_w5_live'), 'kilde-id');
  const panel = SCORECARD_SCHEMA_V3.properties.panels.items;
  assert(panel.required.includes('accumulatedTotal') && panel.required.includes('completeness'), 'panelfelt');
  assert(panel.properties.series.items.properties.shots.items.required.includes('shotNumber'), 'skuddnummer');
  assert(!SCORECARD_SCHEMA_V2.properties.series.items.properties.shots.items.required.includes('shotNumber' as never), 'v2 uten skuddnummer');
  assert(PROMPT_VERSIONS.v3.instructions.includes('Never decide inner ten from the decimal'), 'notasjonsregel');
  assert(!PROMPT_VERSIONS.v2.instructions.includes('panel'), 'v2-instruksjon uendret');
});
test('v3: brukermelding og skjema sendes i én forespørsel (ingen ekstra kall for kildegjenkjenning)', () => {
  const req = buildOpenAiRequest('m', 'image/png', PNG, 'v3') as { input: { content: { type: string }[] }[]; text: { format: { schema: unknown } } };
  assert(req.input[0].content.filter((c) => c.type === 'input_image').length === 1, 'ett bilde');
  assert(req.text.format.schema === SCORECARD_SCHEMA_V3, 'v3-skjema');
});
test('skjema: gyldig avlesning passer appens kontrakt', () => {
  const env = parseAnalyzeEnvelope({ result: VALID_READING, usage: { model: 'gpt-6.1-terra' } });
  assert(env.ok, JSON.stringify(env));
});

// --- Basics ---
test('OPTIONS gir 200 med CORS', async () => {
  const res = await harness().handle(new Request('http://local/', { method: 'OPTIONS' }));
  assert(res.status === 200 && res.headers.get('Access-Control-Allow-Origin') === '*', 'preflight');
});
test('GET gir 405', async () => {
  await expectStatus(await harness().handle(new Request('http://local/', { method: 'GET' })), 405);
});

// --- Kill switch ---
for (const value of ['false', undefined, 'TRUE', '1']) {
  test(`serverbryter ${String(value)} gir 503 uten auth-oppslag eller AI-kall`, async () => {
    const h = harness({ env: { SCORECARD_LAB_ENABLED: value } });
    await expectStatus(await h.handle(post(analyze())), 503, 'slått av');
    assert(h.fetchCalls.length === 0 && h.authCalls === 0, 'ingen kall');
  });
}

// --- Auth / admin ---
test('uten Authorization gir 401', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(analyze(), null)), 401);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('ugyldig sesjon gir 401', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(analyze(), 'Bearer falsk')), 401);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('innlogget ikke-admin gir 403', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(analyze(), USER)), 403);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('feil i admin-oppslag gir 500 (feiler lukket)', async () => {
  const h = harness({ adminThrows: true });
  await expectStatus(await h.handle(post(analyze())), 500);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});

// --- Status check ---
test('statussjekk: admin ser konfigurasjon uten AI-kall, også med bryter av', async () => {
  const h = harness({ env: { SCORECARD_LAB_ENABLED: 'false' } });
  const body = await expectStatus(await h.handle(post({ action: 'status' })), 200);
  assert(body.status.enabled === false && body.status.hasApiKey === true, JSON.stringify(body));
  assert(body.status.models.length === 1 && body.status.models[0].model === 'gpt-6.1-terra', 'modell');
  assert(!JSON.stringify(body).includes('sk-test'), 'nøkkel lekket');
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('statussjekk: allowlist med fire modeller og instruksjonsversjoner', async () => {
  const h = harness({ env: { SCORECARD_MODEL_PRICING: FULL_PRICING } });
  const body = await expectStatus(await h.handle(post({ action: 'status' })), 200);
  assert(body.status.models.length === 4, 'fire modeller');
  assert(body.status.promptVersions.map((p: { id: string }) => p.id).join() === 'v1,v2,v3', 'versjoner');
  assert(body.status.defaultPromptVersion === 'v1', 'standard v1');
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('statussjekk: ikke-admin og anonym avvises', async () => {
  const h = harness();
  await expectStatus(await h.handle(post({ action: 'status' }, USER)), 403);
  await expectStatus(await h.handle(post({ action: 'status' }, null)), 401);
});

// --- Configuration ---
test('manglende nøkkel gir 503', async () => {
  const h = harness({ env: { OPENAI_API_KEY: undefined } });
  await expectStatus(await h.handle(post(analyze())), 503, 'ikke konfigurert');
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('manglende eller ugyldig prisliste gir 503', async () => {
  for (const p of [undefined, '{feil']) {
    const h = harness({ env: { SCORECARD_MODEL_PRICING: p } });
    await expectStatus(await h.handle(post(analyze())), 503, 'ikke konfigurert');
    assert(h.fetchCalls.length === 0, 'ingen AI-kall');
  }
});

// --- Validation ---
const rejects: [string, unknown, number][] = [
  ['ugyldig JSON', '{ikke json', 400],
  ['array-body', '[]', 400],
  ['modell utenfor allowlist', analyze({ model: 'gpt-5' }), 400],
  ['modell som prototype-nøkkel', analyze({ model: 'constructor' }), 400],
  ['modell mangler', analyze({ model: undefined }), 400],
  ['ukjent instruksjonsversjon', analyze({ promptVersion: 'v9' }), 400],
  ['instruksjonsversjon som prototype-nøkkel', analyze({ promptVersion: 'toString' }), 400],
  ['GIF', analyze({ mimeType: 'image/gif' }), 415],
  ['PNG-type med JPEG-innhold', analyze({ imageBase64: JPEG }), 415],
  ['tekst forkledd som PNG', analyze({ imageBase64: btoa('hello world!') }), 415],
  ['ugyldig base64', analyze({ imageBase64: '###' }), 400],
  ['tomt bilde', analyze({ imageBase64: '' }), 400],
];
for (const [name, body, status] of rejects) {
  test(`validering: ${name} gir ${status}`, async () => {
    const h = harness();
    await expectStatus(await h.handle(post(body)), status);
    assert(h.fetchCalls.length === 0, 'ingen AI-kall');
  });
}
test('validering: for stor body gir 413 også uten Content-Length', async () => {
  const h = harness();
  const big = JSON.stringify(analyze({ imageBase64: 'A'.repeat(MAX_BODY_BYTES) }));
  await expectStatus(await h.handle(post(big)), 413);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('validering: dekodet bilde over 8 MB gir 413', async () => {
  const h = harness();
  const header = String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  const b64 = btoa(header + '\0'.repeat(8 * 1024 * 1024));
  await expectStatus(await h.handle(post(analyze({ imageBase64: b64 }))), 413);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});

// --- Success ---
test('suksess: ett kall, store:false, strict skjema, gyldig konvolutt', async () => {
  const h = harness();
  const body = await expectStatus(await h.handle(post(analyze())), 200);
  assert(h.fetchCalls.length === 1, 'nøyaktig ett AI-kall');
  const call = h.fetchCalls[0];
  assert(call.url === OPENAI_URL, 'url');
  assert(call.body.model === 'gpt-6.1-terra' && call.body.store === false, 'model/store');
  const fmt = (call.body.text as { format: Record<string, unknown> }).format;
  assert(fmt.type === 'json_schema' && fmt.strict === true, 'format');
  assert(typeof call.body.max_output_tokens === 'number', 'output-tak');
  assert(body.usage.estimatedCostUsd === 0.016525, `kostnad ${body.usage.estimatedCostUsd}`);
  const env = parseAnalyzeEnvelope(body);
  assert(env.ok && env.usage.reasoningTokens === 2500 && env.result.source.model === 'gpt-6.1-terra', JSON.stringify(env));
  assert(body.promptVersion === 'v1' && call.body.instructions === PROMPT_VERSIONS.v1.instructions, 'standard v1');
});
test('instruksjon v2: eget skjema, ett kall, versjon i svaret', async () => {
  const h = harness({ env: { SCORECARD_MODEL_PRICING: FULL_PRICING } });
  const body = await expectStatus(await h.handle(post(analyze({ model: 'gpt-6-luna', promptVersion: 'v2' }))), 200);
  assert(h.fetchCalls.length === 1, 'ett kall');
  const call = h.fetchCalls[0].body;
  const fmt = (call.text as { format: { schema: unknown } }).format;
  assert(call.model === 'gpt-6-luna' && call.instructions === PROMPT_VERSIONS.v2.instructions, 'modell/instruksjon');
  assert(JSON.stringify(fmt.schema) === JSON.stringify(SCORECARD_SCHEMA_V2), 'skjema v2');
  assert(body.promptVersion === 'v2', 'versjon');
});
test('instruksjon v1 er bevart som baseline', () => {
  const v1 = PROMPT_VERSIONS.v1.instructions;
  assert(v1.includes('Respond with schemaVersion 1.') && v1.includes('Never compute, correct or invent values.'), 'v1');
  const v2 = PROMPT_VERSIONS.v2.instructions;
  for (const s of ['Klasse 2', 'H1', 'NO-DFS 15m Rifle', '6K+4L', '*.7', 'X.4', 'Omgang', 'printedAt', 'directionUncertain']) {
    assert(v2.includes(s), `v2 mangler ${s}`);
  }
});

// --- Upstream failures (no retry) ---
const upstream: [string, () => Promise<Response>, number, string][] = [
  ['OpenAI 500', async () => new Response('{"error":{}}', { status: 500 }), 502, '500'],
  ['OpenAI 429', async () => new Response('{"error":{}}', { status: 429 }), 502, 'kvote'],
  ['OpenAI 401', async () => new Response('{"error":{}}', { status: 401 }), 502, 'nøkkelen'],
  ['ikke-JSON-svar fra OpenAI', async () => new Response('<html>', { status: 200 }), 502, ''],
  ['status incomplete', async () => new Response(JSON.stringify(openAiBody({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }))), 502, 'ufullstendig'],
  ['status failed', async () => new Response(JSON.stringify(openAiBody({ status: 'failed' }))), 502, 'ufullstendig'],
  ['refusal', async () => new Response(JSON.stringify(openAiBody({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'nei' }] }] }))), 422, 'avviste'],
  ['tomt output', async () => new Response(JSON.stringify(openAiBody({ output: [] }))), 502, 'manglet'],
  ['output_text er ikke JSON', async () => new Response(JSON.stringify(openAiBody({ output: [{ type: 'message', content: [{ type: 'output_text', text: '{avbrutt' }] }] }))), 502, 'JSON'],
  ['nettverksfeil', async () => { throw new TypeError('fetch failed'); }, 502, 'nå'],
];
for (const [name, respond, status, msg] of upstream) {
  test(`AI-feil: ${name} gir ${status}, ingen retry`, async () => {
    const h = harness({ respond });
    await expectStatus(await h.handle(post(analyze())), status, msg);
    assert(h.fetchCalls.length === 1, `kall: ${h.fetchCalls.length}`);
  });
}
test('AI-feil: forbruk returneres ved ufullstendig svar', async () => {
  const h = harness({ respond: async () => new Response(JSON.stringify(openAiBody({ status: 'incomplete' }))) });
  const body = await expectStatus(await h.handle(post(analyze())), 502);
  const env = parseAnalyzeEnvelope(body);
  assert(!env.ok && env.usage?.outputTokens === 3000, JSON.stringify(env));
});
test('AI-feil: timeout gir 504, ingen retry', async () => {
  const h = harness({
    timeoutMs: 30,
    respond: (signal) =>
      new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
  });
  await expectStatus(await h.handle(post(analyze())), 504, 'tide');
  assert(h.fetchCalls.length === 1, 'ett kall');
});

// --- User mode (ordinary import) ---
const userAnalyze = (over: Record<string, unknown> = {}) => ({ mode: 'user', mimeType: 'image/png', imageBase64: PNG, ...over });

test('kompatibilitet: publisert klient uten resultContract får v2 og eksisterende kvoteflyt', async () => {
  const h = harness();
  const body = await expectStatus(await h.handle(post(userAnalyze(), USER)), 200);
  assert(h.fetchCalls.length === 1 && h.fetchCalls[0].body.model === USER_DEFAULT_MODEL, 'servervalgt modell');
  assert(h.fetchCalls[0].body.instructions === PROMPT_VERSIONS[LEGACY_USER_PROMPT_VERSION].instructions, 'v2-instruksjon');
  assert(body.promptVersion === 'v2', String(body.promptVersion));
  assert(h.reserveCalls.length === 1 && h.costCalls.length === 1, 'kvote reservert og kostnad ført');
  const env = parseAnalyzeEnvelope(body);
  assert(env.ok, JSON.stringify(env));
});
test('kompatibilitet: ukjent resultContract avvises uten AI-kall og uten kvotebruk', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(userAnalyze({ resultContract: 4 }), USER)), 400, 'resultatkontrakt');
  assert(h.fetchCalls.length === 0 && h.reserveCalls.length === 0, 'ingen kall');
});
test('brukermodus: vanlig bruker får avlesning med servervalgt modell og v3 (AI-Resultatimport)', async () => {
  const h = harness();
  const body = await expectStatus(await h.handle(post(userAnalyze({ resultContract: 3 }), USER)), 200);
  assert(h.fetchCalls.length === 1, 'ett AI-kall');
  assert(h.fetchCalls[0].body.model === USER_DEFAULT_MODEL, String(h.fetchCalls[0].body.model));
  assert(h.fetchCalls[0].body.instructions === PROMPT_VERSIONS[USER_PROMPT_VERSION].instructions, 'v3-instruksjon');
  assert(body.promptVersion === 'v3', String(body.promptVersion));
  assert(h.reserveCalls.length === 1 && h.reserveCalls[0].userId === 'u' && h.reserveCalls[0].mode === 'user', JSON.stringify(h.reserveCalls));
  assert(h.costCalls.length === 1 && h.costCalls[0].id === 'r1', JSON.stringify(h.costCalls));
});
test('brukermodus: modell og prompt fra klienten avvises', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(userAnalyze({ model: 'gpt-6.2-astra' }), USER)), 400, 'serveren');
  await expectStatus(await h.handle(post(userAnalyze({ promptVersion: 'v1' }), USER)), 400, 'serveren');
  assert(h.fetchCalls.length === 0 && h.reserveCalls.length === 0, 'ingen kall');
});
test('brukermodus: SCORECARD_USER_MODEL må finnes i prislisten', async () => {
  const ok = harness({ env: { SCORECARD_MODEL_PRICING: FULL_PRICING, SCORECARD_USER_MODEL: 'gpt-6-luna' } });
  await expectStatus(await ok.handle(post(userAnalyze(), USER)), 200);
  assert(ok.fetchCalls[0].body.model === 'gpt-6-luna', 'luna');
  const bad = harness({ env: { SCORECARD_USER_MODEL: 'gpt-6.2-astra' } });
  await expectStatus(await bad.handle(post(userAnalyze(), USER)), 503, 'konfigurert');
  assert(bad.fetchCalls.length === 0, 'ingen AI-kall');
});
test('brukermodus: avslått flagg gir 503 uten AI-kall og uten kvotebruk', async () => {
  const h = harness({ flag: false });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 503, 'slått av');
  assert(h.fetchCalls.length === 0 && h.reserveCalls.length === 0, 'ingen kall');
});
test('brukermodus: flagg-oppslag feiler gir 500', async () => {
  const h = harness({ flagThrows: true });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 500);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('brukermodus: lab-bryteren styrer ikke brukermodus', async () => {
  const h = harness({ env: { SCORECARD_LAB_ENABLED: 'false' } });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 200);
});
test('brukermodus: uten innlogging 401', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(userAnalyze(), null)), 401);
  await expectStatus(await h.handle(post(userAnalyze(), 'Bearer ukjent')), 401);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('brukermodus: daglig grense gir 429 uten AI-kall', async () => {
  const h = harness({ quotaLeft: 1 });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 200);
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 429, 'dagens');
  assert(h.fetchCalls.length === 1, `kall: ${h.fetchCalls.length}`);
});
test('brukermodus: kvote-feil gir 500 uten AI-kall', async () => {
  const h = harness({ reserveThrows: true });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 500, 'forbruksgrensen');
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('brukermodus: ugyldig bilde bruker ikke kvote', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(userAnalyze({ mimeType: 'image/jpeg' }), USER)), 415);
  await expectStatus(await h.handle(post(userAnalyze({ mimeType: 'application/pdf' }), USER)), 415);
  await expectStatus(await h.handle(post(userAnalyze({ imageBase64: '' }), USER)), 400);
  assert(h.reserveCalls.length === 0 && h.fetchCalls.length === 0, 'ingen kall');
});
test('brukermodus: status viser flagg og grense, ingen modeller eller priser', async () => {
  const h = harness({ env: { SCORECARD_USER_DAILY_LIMIT: '7' } });
  const body = await expectStatus(await h.handle(post({ mode: 'user', action: 'status' }, USER)), 200);
  assert(JSON.stringify(body) === '{"status":{"enabled":true,"allowed":true,"dailyLimit":7}}', JSON.stringify(body));
});
test('brukermodus: daglig grense tolkes defensivt', () => {
  assert(userDailyLimit(undefined) === 20 && userDailyLimit('0') === 20 && userDailyLimit('abc') === 20, 'default');
  assert(userDailyLimit('500') === 20 && userDailyLimit('3') === 3 && userDailyLimit('2.5') === 20, 'grenser');
});
test('adminmodus: vanlig bruker får fortsatt 403 i laben, også med flagget på', async () => {
  const h = harness({ flag: true });
  await expectStatus(await h.handle(post(analyze(), USER)), 403);
  await expectStatus(await h.handle(post({ action: 'status' }, USER)), 403);
  await expectStatus(await h.handle(post({ ...analyze(), mode: 'admin' }, USER)), 403);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
test('adminmodus: laben bruker ikke brukerkvoten', async () => {
  const h = harness();
  await expectStatus(await h.handle(post(analyze())), 200);
  assert(h.reserveCalls.length === 0, 'ingen kvote');
});

// --- DEV allowlist and global limits ---
test('tilgangsliste: ikke-godkjent bruker f\u00e5r 403 uten kvote eller AI-kall', async () => {
  const h = harness({ allowed: false });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 403, 'tilgang');
  assert(h.reserveCalls.length === 0 && h.fetchCalls.length === 0, 'ingen kall');
});
test('tilgangsliste: status viser allowed=false for ikke-godkjent bruker', async () => {
  const h = harness({ allowed: false });
  const body = await expectStatus(await h.handle(post({ mode: 'user', action: 'status' }, USER)), 200);
  assert(body.status.enabled === true && body.status.allowed === false, JSON.stringify(body));
});
test('tilgangsliste: feil i oppslag feiler lukket (500, ingen AI-kall)', async () => {
  const h = harness({ allowedThrows: true });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 500);
  assert(h.reserveCalls.length === 0 && h.fetchCalls.length === 0, 'ingen kall');
});
test('tilgangsliste: flagg av gir 503 selv for godkjent bruker', async () => {
  const h = harness({ flag: false });
  await expectStatus(await h.handle(post(userAnalyze(), USER)), 503);
  assert(h.fetchCalls.length === 0, 'ingen AI-kall');
});
for (const [reason, status] of [['global_limit', 429], ['global_cost', 429], ['not_allowed', 403], ['user_limit', 429]] as const) {
  test(`reservasjon avvist (${reason}) gir ${status} uten AI-kall`, async () => {
    const h = harness({ reserveReason: reason });
    await expectStatus(await h.handle(post(userAnalyze(), USER)), status);
    assert(h.fetchCalls.length === 0 && h.costCalls.length === 0, 'ingen kostnad');
  });
}
test('globale grenser: standard 60/5 USD, env overstyrer, ugyldige verdier ignoreres', async () => {
  const h = harness();
  await h.handle(post(userAnalyze(), USER));
  assert(h.reserveCalls[0].global === 60 && h.reserveCalls[0].globalUsd === 5, JSON.stringify(h.reserveCalls[0]));
  const h2 = harness({ env: { SCORECARD_GLOBAL_DAILY_LIMIT: '10', SCORECARD_GLOBAL_DAILY_USD: '1.5' } });
  await h2.handle(post(userAnalyze(), USER));
  assert(h2.reserveCalls[0].global === 10 && h2.reserveCalls[0].globalUsd === 1.5, 'overstyrt');
  const h3 = harness({ env: { SCORECARD_GLOBAL_DAILY_LIMIT: '-1', SCORECARD_GLOBAL_DAILY_USD: 'abc' } });
  await h3.handle(post(userAnalyze(), USER));
  assert(h3.reserveCalls[0].global === 60 && h3.reserveCalls[0].globalUsd === 5, 'fallback');
});
test('samtidighet: kvote 2 og 5 parallelle foresp\u00f8rsler gir n\u00f8yaktig 2 AI-kall', async () => {
  const h = harness({ quotaLeft: 2 });
  const res = await Promise.all(Array.from({ length: 5 }, () => h.handle(post(userAnalyze(), USER))));
  const codes = res.map((r) => r.status).sort();
  assert(JSON.stringify(codes) === '[200,200,429,429,429]', JSON.stringify(codes));
  assert(h.fetchCalls.length === 2, `AI-kall ${h.fetchCalls.length}`);
});

(async () => {
  // AbortSignal.timeout does not keep Node alive on its own.
  const keepAlive = setInterval(() => {}, 1000);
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
  clearInterval(keepAlive);
  console.log(`\n${tests.length - failed}/${tests.length} bestått`);
  if (failed) process.exit(1);
})();
