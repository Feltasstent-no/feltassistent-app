/*
 * Request handling for scorecard-analyze. Kept free of Deno and Supabase imports so it
 * can be exercised with mocks; index.ts wires in the real environment.
 * Never logs image content, model output or personal data.
 */

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_BODY_BYTES = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64 * 1024;
export const OPENAI_URL = "https://api.openai.com/v1/responses";
const DEFAULT_TIMEOUT_MS = 120_000;
export const MAX_OUTPUT_TOKENS = 16_000;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type AcceptedType = (typeof ACCEPTED_TYPES)[number];

export interface ModelPrice {
  input: number;
  cachedInput: number;
  output: number;
}

export interface Usage {
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  durationMs: number;
}

export interface HandlerDeps {
  env: (name: string) => string | undefined;
  fetch: typeof fetch;
  /** Resolves the caller from the Authorization header; null when the session is invalid. */
  authenticate: (authHeader: string) => Promise<{ userId: string } | null>;
  /** Throws when the lookup itself fails. */
  isAdmin: (userId: string) => Promise<boolean>;
  /** Reads public.app_feature_flags; throws when the lookup fails. */
  isFeatureEnabled: (key: string) => Promise<boolean>;
  /** Server allowlist (main flag + approved DEV testers when the allowlist is on); throws when the lookup fails. */
  isImportAllowed: (userId: string) => Promise<boolean>;
  /**
   * Atomically re-checks access, the global 24 h count and cost limits and the per-user limit, and
   * records the reading; throws when the database call fails.
   */
  reserveAnalysis: (
    userId: string,
    model: string,
    promptVersion: string,
    limits: AnalysisLimits,
  ) => Promise<{ allowed: boolean; id?: string; reason?: string }>;
  recordAnalysisCost: (id: string, estimatedCostUsd: number) => Promise<void>;
  timeoutMs?: number;
  now?: () => number;
  log?: (message: string) => void;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const isPrice = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Parses SCORECARD_MODEL_PRICING. Invalid entries are dropped; the result doubles as the model allowlist. */
export function parsePricing(raw: string | undefined): Map<string, ModelPrice> {
  const out = new Map<string, ModelPrice>();
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return out;
  for (const [model, p] of Object.entries(parsed)) {
    if (!/^[a-z0-9][a-z0-9.\-]{0,63}$/.test(model) || typeof p !== "object" || p === null) continue;
    const price = p as Record<string, unknown>;
    if (!isPrice(price.input) || !isPrice(price.output)) continue;
    if (price.cachedInput !== undefined && !isPrice(price.cachedInput)) continue;
    out.set(model, {
      input: price.input,
      output: price.output,
      cachedInput: isPrice(price.cachedInput) ? price.cachedInput : price.input,
    });
  }
  return out;
}

function matchesMagicBytes(bytes: Uint8Array, type: AcceptedType): boolean {
  const at = (i: number, ...v: number[]) => v.every((b, k) => bytes[i + k] === b);
  if (type === "image/jpeg") return at(0, 0xff, 0xd8, 0xff);
  if (type === "image/png") return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
}

function decodeBase64(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Reads at most `max` bytes; null if the body is larger, regardless of Content-Length. */
async function readBodyLimited(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/**
 * OpenAI reports output_tokens including reasoning tokens, and input_tokens including
 * cached tokens. Reasoning is therefore only shown, never added on top.
 */
export function buildUsage(raw: unknown, model: string, price: ModelPrice, durationMs: number): Usage {
  const u = (raw ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
  const inputTokens = n(u.input_tokens);
  const cachedInputTokens = Math.min(n((u.input_tokens_details as Record<string, unknown>)?.cached_tokens), inputTokens);
  const outputTokens = n(u.output_tokens);
  const reasoningTokens = Math.min(n((u.output_tokens_details as Record<string, unknown>)?.reasoning_tokens), outputTokens);
  const cost =
    ((inputTokens - cachedInputTokens) * price.input + cachedInputTokens * price.cachedInput + outputTokens * price.output) /
    1_000_000;
  return {
    model,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens: n(u.total_tokens) || inputTokens + outputTokens,
    estimatedCostUsd: Math.round(cost * 1_000_000) / 1_000_000,
    durationMs,
  };
}

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });

export const SCORECARD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "vendor", "metadata", "series", "reportedTotal", "reportedInnerTens", "warnings"],
  properties: {
    schemaVersion: { type: "integer", enum: [1] },
    vendor: { type: "string", enum: ["megalink", "kongsberg", "unknown"] },
    metadata: {
      type: "object",
      additionalProperties: false,
      required: [
        "shooterName", "date", "eventType", "eventName", "organizer",
        "shooterClass", "program", "distanceMeters", "position",
      ],
      properties: {
        shooterName: { type: ["string", "null"] },
        date: { type: ["string", "null"], description: "YYYY-MM-DD if legible" },
        eventType: nullable({ type: "string", enum: ["competition", "training", "unknown"] }),
        eventName: { type: ["string", "null"] },
        organizer: { type: ["string", "null"] },
        shooterClass: { type: ["string", "null"] },
        program: { type: ["string", "null"] },
        distanceMeters: { type: ["integer", "null"] },
        position: nullable({ type: "string", enum: ["prone", "standing", "kneeling", "unknown"] }),
      },
    },
    series: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "kind", "expectedShotCount", "reportedSum", "reportedInnerTens", "shots"],
        properties: {
          label: { type: "string" },
          kind: { type: "string", enum: ["sighter", "counting"] },
          expectedShotCount: { type: ["integer", "null"] },
          reportedSum: { type: ["integer", "null"] },
          reportedInnerTens: { type: ["integer", "null"] },
          shots: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["notation", "direction", "confidence", "uncertain"],
              properties: {
                notation: { type: "string" },
                direction: nullable({ type: "string", enum: ["C", "N", "NE", "E", "SE", "S", "SW", "W", "NW"] }),
                confidence: { type: ["number", "null"], minimum: 0, maximum: 1 },
                uncertain: { type: "boolean" },
              },
            },
          },
        },
      },
    },
    reportedTotal: { type: ["integer", "null"] },
    reportedInnerTens: { type: ["integer", "null"] },
    warnings: { type: "array", items: { type: "string" } },
  },
};

const INSTRUCTIONS = `You transcribe Norwegian rifle shooting scorecards (Megalink or Kongsberg electronic targets).
Transcribe exactly what is printed. Never compute, correct or invent values.
Shot notation, copied as printed:
- An asterisk marks an inner ten: "*", "*.7", "*10.7" (Kongsberg). Keep the asterisk.
- "X" or "X.4" is a ten without inner-ten marking. Plain numbers like "9", "9.9", "10" as printed.
- "M" or "0" is a miss. Use a dot as decimal sign.
Series: kind "sighter" for practice/proeve shots, "counting" for scored series. Keep the card's own order and labels.
reportedSum / reportedInnerTens / reportedTotal: only what the card prints, else null. Inner tens are often printed as a count after the sum (e.g. "49 3*" or "343-10").
If a value is unreadable, give your best reading, set uncertain=true and a low confidence. Do not guess direction unless clearly shown; otherwise null.
Put any doubts (cropped card, glare, unknown layout) in warnings, in Norwegian.
Respond with schemaVersion 1.`;

const nullableString = { type: ["string", "null"] };
const v1Props = SCORECARD_SCHEMA.properties;
const v1Series = v1Props.series.items;
const v1Shot = v1Series.properties.shots.items;

/** v1 plus read details, printed position per series and arrow uncertainty. */
export const SCORECARD_SCHEMA_V2 = {
  ...SCORECARD_SCHEMA,
  required: [...SCORECARD_SCHEMA.required, "details"],
  properties: {
    ...v1Props,
    schemaVersion: { type: "integer", enum: [2] },
    details: {
      type: "object",
      additionalProperties: false,
      required: [
        "eventDate", "eventNameDate", "printedAt", "classField", "relayOrLane",
        "targetDefinition", "suggestedEventType", "suggestionReason",
      ],
      properties: {
        eventDate: { ...nullableString, description: "Event/competition date as printed, YYYY-MM-DD" },
        eventNameDate: { ...nullableString, description: "Date that appears inside the event name, YYYY-MM-DD" },
        printedAt: { ...nullableString, description: "Print or export timestamp as printed" },
        classField: { ...nullableString, description: "Value of the dedicated class field, e.g. 'Klasse 2'" },
        relayOrLane: { ...nullableString, description: "Relay/lane/heat codes such as 'H1'" },
        targetDefinition: { ...nullableString, description: "Target definition, e.g. 'NO-DFS 15m Rifle'" },
        suggestedEventType: nullable({ type: "string", enum: ["competition", "training"] }),
        suggestionReason: nullableString,
      },
    },
    series: {
      ...v1Props.series,
      items: {
        ...v1Series,
        required: [...v1Series.required, "positionText", "targetBox"],
        properties: {
          ...v1Series.properties,
          positionText: { ...nullableString, description: "Position label as printed, e.g. 'Liggende', 'Kne', '6K+4L'" },
          targetBox: nullable({
            type: "object",
            description: "Bounding box of this series' printed target graphic, normalized 0-1 to the image as received",
            additionalProperties: false,
            required: ["x", "y", "width", "height", "uncertain"],
            properties: {
              x: { type: "number", minimum: 0, maximum: 1 },
              y: { type: "number", minimum: 0, maximum: 1 },
              width: { type: "number", minimum: 0, maximum: 1 },
              height: { type: "number", minimum: 0, maximum: 1 },
              uncertain: { type: "boolean" },
            },
          }),
          shots: {
            ...v1Series.properties.shots,
            items: {
              ...v1Shot,
              required: [...v1Shot.required, "directionUncertain"],
              properties: { ...v1Shot.properties, directionUncertain: { type: "boolean" } },
            },
          },
        },
      },
    },
  },
};

const INSTRUCTIONS_V2 = `You transcribe Norwegian rifle shooting scorecards (Megalink or Kongsberg electronic targets).
Transcribe exactly what is printed. Never compute, correct or invent values. Leave a field null rather than guessing.

Shot values (most important; keep this accuracy):
- An asterisk marks an inner ten: "*", "*.7", "*10.7" (Kongsberg). Keep the asterisk and the decimal exactly.
- "X" or "X.4" is a ten without inner-ten marking. Plain numbers like "9", "9.9", "10" as printed.
- "M" or "0" is a miss. Use a dot as decimal sign. Never convert one notation into another.
- reportedSum / reportedInnerTens / reportedTotal: only what the card prints, else null. Inner tens are often printed after the sum (e.g. "49 3*" or "343-10").
- If a value is unreadable, give your best reading, set uncertain=true and a low confidence.

Arrows: direction only when an arrow is clearly visible. If an arrow is present but ambiguous, give your best reading and set directionUncertain=true. If no arrow can be seen, direction=null and directionUncertain=false.

Series: kind "sighter" for practice/proeve shots, "counting" for every scored series. Keep the card's order and its own labels exactly (e.g. "Liggende", "Kne", "6K+4L", "Omgang", any named extra competition). Put the printed position label of each series in positionText; null if none is printed. Do not decide which series belong to which competition.

Target graphics: many cards print a small target image per series (Megalink: next to or above each series row; Kongsberg: one target per series block). For each series, give targetBox around that series' own target graphic only, as fractions of the full image as you received it: x and y are the top-left corner (0 = left/top edge, 1 = right/bottom edge), width and height are fractions of the image width and height. Set uncertain=true if you are not sure which series the graphic belongs to or where its edges are. If the series has no visible target graphic, or you cannot identify it, targetBox=null. Never box the whole card, text or tables, and never guess.

Megalink:
- The shooter class is in its own field in the top area (e.g. "Klasse 2"). Copy it to classField and shooterClass.
- Codes such as "H1" are relay/lane/heat codes: put them in relayOrLane, never in shooterClass.
- "NO-DFS 15m Rifle" and similar are target definitions: put them in targetDefinition. Only fill program if a program name is printed separately.

Kongsberg:
- Keep "*.7", "X.4" and similar notation unchanged and keep original series names including "Omgang".
- Do not fill distanceMeters or position unless printed.

Dates:
- eventDate: the event/competition date. eventNameDate: a date that is part of the event name. printedAt: the print/export timestamp. Keep them separate.
- metadata.date = eventDate when printed, else null.
- If dates disagree, say so in warnings.

Event type: metadata.eventType only from explicit printed evidence, else "unknown". suggestedEventType may propose competition or training when there is reasonable evidence (event name, organiser, relay codes); give the evidence in suggestionReason. Otherwise null.

Put any doubts (cropped card, glare, unknown layout, conflicting dates) in warnings, in Norwegian.
Respond with schemaVersion 2.`;

const v2Series = SCORECARD_SCHEMA_V2.properties.series.items;
const v2Shot = v2Series.properties.shots.items;
const box = SCORECARD_SCHEMA_V2.properties.series.items.properties.targetBox;
const nullableInt = { type: ["integer", "null"] };

export const SOURCE_TYPES = ["scorecard", "monitor", "live", "unknown"] as const;
export const SOURCE_IDS = [
  "megalink_scorecard", "kongsberg_scorecard", "megalink_monitor", "kongsberg_monitor",
  "megalink_live", "kongsberg_w5_live", "unknown",
] as const;
export const COMPLETENESS = ["complete", "partial", "in_progress", "aggregates_only", "partial_shots", "unknown"] as const;

/** v2 series plus the original shot number as shown and whether only the aggregate is visible. */
const V3_SERIES = {
  ...v2Series,
  required: [...v2Series.required, "seriesNumber", "aggregateOnly"],
  properties: {
    ...v2Series.properties,
    seriesNumber: { ...nullableInt, description: "Series number as shown, e.g. 3 for 'Serie 3'" },
    aggregateOnly: { type: "boolean", description: "Only the series total is visible, no individual shots" },
    shots: {
      ...v2Series.properties.shots,
      items: {
        ...v2Shot,
        required: [...v2Shot.required, "shotNumber"],
        properties: {
          ...v2Shot.properties,
          shotNumber: { ...nullableInt, description: "Original shot number as shown (e.g. 21), null if not shown" },
        },
      },
    },
  },
};

/** One shooter's result as shown in its own panel/card. A scorecard or single monitor has exactly one. */
const V3_PANEL = {
  type: "object",
  additionalProperties: false,
  required: [
    "shooterName", "club", "shooterClass", "lane", "targetNumber", "seriesProgram", "visibleSeriesLabel",
    "visibleTotal", "visibleInnerTens", "accumulatedTotal", "accumulatedInnerTens", "completeness",
    "panelBox", "uncertain", "series", "reportedTotal", "reportedInnerTens",
  ],
  properties: {
    shooterName: nullableString,
    club: nullableString,
    shooterClass: { ...nullableString, description: "Class as shown, e.g. 'V55', 'J', '4', 'Klasse 2'" },
    lane: { ...nullableString, description: "Lane/relay code as shown, e.g. 'H1'" },
    targetNumber: { ...nullableInt, description: "Skive/target number as shown" },
    seriesProgram: { ...nullableString, description: "Program text of the visible series, e.g. '6K+4L', '3S+3K+4L'" },
    visibleSeriesLabel: { ...nullableString, description: "Label of the series/omgang currently shown" },
    visibleTotal: { ...nullableInt, description: "Total of the visible series/omgang as shown, e.g. 95 in '95/2'" },
    visibleInnerTens: { ...nullableInt, description: "Inner tens of the visible series, e.g. 2 in '95/2'" },
    accumulatedTotal: { ...nullableInt, description: "Accumulated total as shown (SUM/TOT), e.g. 242 in '242/8'" },
    accumulatedInnerTens: nullableInt,
    completeness: { type: "string", enum: COMPLETENESS },
    panelBox: box,
    uncertain: { type: "boolean" },
    series: { type: "array", items: V3_SERIES },
    reportedTotal: { ...nullableInt, description: "Printed final total of a finished result only" },
    reportedInnerTens: nullableInt,
  },
};

export const SCORECARD_SCHEMA_V3 = {
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "vendor", "sourceType", "sourceId", "sourceUncertain", "metadata", "details", "panels", "warnings"],
  properties: {
    schemaVersion: { type: "integer", enum: [3] },
    vendor: v1Props.vendor,
    sourceType: { type: "string", enum: SOURCE_TYPES },
    sourceId: { type: "string", enum: SOURCE_IDS },
    sourceUncertain: { type: "boolean" },
    metadata: v1Props.metadata,
    details: SCORECARD_SCHEMA_V2.properties.details,
    panels: { type: "array", items: V3_PANEL },
    warnings: v1Props.warnings,
  },
};

const INSTRUCTIONS_V3 = `You transcribe Norwegian rifle shooting results from images. The image can be:
- scorecard: a printed Megalink or Kongsberg card (gravlapp)
- monitor: a photo of a Megalink or Kongsberg shooter monitor
- live: a screenshot of Megalink Live or Kongsberg W5 / WinGPS Cloud showing one or more shooter panels
Set vendor, sourceType and sourceId from what is visible. If unsure, use "unknown" and set sourceUncertain=true.

Transcribe exactly what is shown. Never compute, correct, complete or invent values. Leave a field null rather than guessing.

Shot values (most important; keep this accuracy):
- An asterisk marks an inner ten: "*", "*.7", "*10.7", "*10.5". Keep the asterisk and the decimal exactly.
- "X" or "X.4" is a ten without inner-ten marking. Plain numbers like "9", "9.9", "10.4" as shown. Never decide inner ten from the decimal.
- "M" or "0" printed as a shot is a miss. Use a dot as decimal sign. Never convert one notation into another.
- shotNumber: the shot number as shown next to the shot (e.g. 21, 22). Keep original numbers; null if no number is shown.
- If a value is unreadable, give your best reading, set uncertain=true and a low confidence.

Panels: one entry per shooter panel/card. A scorecard or a single monitor gives exactly one panel. A live view with many shooters gives one panel per shooter, in reading order. Never merge panels. panelBox: the panel's area as fractions of the image (x,y top-left, width,height), null if unclear.

Per panel:
- series: only series that are visible. If only a series total is shown (e.g. a row of series sums), add the series with shots=[] and aggregateOnly=true and its reportedSum. Do not add series that are not shown. A series shown as 0 that has not been shot yet must be left out.
- visibleTotal/visibleInnerTens: the result of the visible series/omgang (e.g. "95/2"). accumulatedTotal/accumulatedInnerTens: the running total (SUM, TOT, "242/8"). Keep SUM, TOT and S-10 separate; never add them up.
- reportedTotal: only a printed final total of a finished result, else null.
- completeness: "complete" only when the result is clearly finished; "in_progress" for running live/monitor results; "aggregates_only" when no individual shots are shown; "partial_shots" when only some series have individual shots; "partial" when only part of the result is visible; else "unknown". A total alone does not mean complete.
- Kongsberg: keep "*.7", "X.4" and series names including "Omgang".
- Megalink: class in its own field (e.g. "Klasse 2"); codes like "H1" are lane/relay codes.

Scorecard fields (metadata, details, positionText, targetBox, directions) follow the same rules as for printed cards: direction only when an arrow is clearly visible; targetBox only around that series' own target graphic.
Dates: eventDate, eventNameDate and printedAt are separate. Never use a date that is not shown.

Put any doubts (cropped, glare, unknown layout, several shooters) in warnings, in Norwegian.
Respond with schemaVersion 3.`;

export const PROMPT_VERSIONS = {
  v1: { instructions: INSTRUCTIONS, schema: SCORECARD_SCHEMA, label: "v1 – baseline" },
  v2: { instructions: INSTRUCTIONS_V2, schema: SCORECARD_SCHEMA_V2, label: "v2 – metadata, stilling og skiveutsnitt" },
  v3: { instructions: INSTRUCTIONS_V3, schema: SCORECARD_SCHEMA_V3, label: "v3 – AI-Resultatimport: kilde, paneler og delresultater" },
} as const;
export type PromptVersion = keyof typeof PROMPT_VERSIONS;
export const DEFAULT_PROMPT_VERSION: PromptVersion = "v1";

function isPromptVersion(v: unknown): v is PromptVersion {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(PROMPT_VERSIONS, v);
}

export function buildOpenAiRequest(
  model: string,
  mimeType: string,
  imageBase64: string,
  promptVersion: PromptVersion = DEFAULT_PROMPT_VERSION,
) {
  const prompt = PROMPT_VERSIONS[promptVersion];
  return {
    model,
    store: false,
    instructions: prompt.instructions,
    max_output_tokens: MAX_OUTPUT_TOKENS,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: promptVersion === "v3" ? "Transcribe the results in this image." : "Transcribe this scorecard." },
          { type: "input_image", image_url: `data:${mimeType};base64,${imageBase64}`, detail: "high" },
        ],
      },
    ],
    text: {
      format: { type: "json_schema", name: "scorecard_reading", strict: true, schema: prompt.schema },
    },
  };
}

function extractOutput(body: Record<string, unknown>): { text: string | null; refusal: boolean } {
  const output = Array.isArray(body.output) ? body.output : [];
  for (const item of output as Record<string, unknown>[]) {
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content as Record<string, unknown>[]) {
      if (part?.type === "refusal") return { text: null, refusal: true };
      if (part?.type === "output_text" && typeof part.text === "string") return { text: part.text, refusal: false };
    }
  }
  return { text: null, refusal: false };
}

const TOO_LARGE = "Bildet er større enn 8 MB";

/** Ordinary users never choose model or prompt; these are decided here and by server secrets. */
export const USER_DEFAULT_MODEL = "gpt-6.1-terra";
export const USER_PROMPT_VERSION: PromptVersion = "v3";
/** Clients that do not send resultContract=3 (already published frontends) keep the v2 contract. */
export const LEGACY_USER_PROMPT_VERSION: PromptVersion = "v2";
export const RESULT_CONTRACT = 3;
export const USER_DEFAULT_DAILY_LIMIT = 20;
export const IMPORT_FEATURE_FLAG = "scorecard_import";

export function userDailyLimit(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? n : USER_DEFAULT_DAILY_LIMIT;
}

export interface AnalysisLimits {
  user: number;
  global: number;
  globalUsd: number;
}

export const GLOBAL_DEFAULT_DAILY_LIMIT = 60;
export const GLOBAL_DEFAULT_DAILY_USD = 5;

export function analysisLimits(env: (name: string) => string | undefined): AnalysisLimits {
  const count = Number(env("SCORECARD_GLOBAL_DAILY_LIMIT"));
  const usd = Number(env("SCORECARD_GLOBAL_DAILY_USD"));
  return {
    user: userDailyLimit(env("SCORECARD_USER_DAILY_LIMIT")),
    global: Number.isInteger(count) && count >= 1 && count <= 2000 ? count : GLOBAL_DEFAULT_DAILY_LIMIT,
    globalUsd: Number.isFinite(usd) && usd > 0 && usd <= 500 ? usd : GLOBAL_DEFAULT_DAILY_USD,
  };
}

const LIMIT_MESSAGES: Record<string, (l: AnalysisLimits) => [number, string]> = {
  not_allowed: () => [403, "Du har ikke tilgang til import av gravlapp"],
  global_limit: () => [429, "Dagens samlede grense for AI-avlesning er nådd. Prøv igjen senere."],
  global_cost: () => [429, "Dagens samlede grense for AI-avlesning er nådd. Prøv igjen senere."],
  user_limit: (l) => [429, `Du har brukt dagens ${l.user} avlesninger. Prøv igjen senere.`],
};

type ImageInput = { mimeType: AcceptedType; imageBase64: string };

function readImage(body: Record<string, unknown>): ImageInput | Response {
  const mimeType = body.mimeType;
  if (typeof mimeType !== "string" || !(ACCEPTED_TYPES as readonly string[]).includes(mimeType)) {
    return json(415, { error: "Kun JPEG, PNG og WEBP støttes" });
  }
  const imageBase64 = body.imageBase64;
  if (typeof imageBase64 !== "string" || imageBase64.length === 0) return json(400, { error: "Bilde mangler" });
  const bytes = decodeBase64(imageBase64);
  if (!bytes || bytes.length === 0) return json(400, { error: "Bildet kunne ikke leses" });
  if (bytes.length > MAX_IMAGE_BYTES) return json(413, { error: TOO_LARGE });
  if (!matchesMagicBytes(bytes, mimeType as AcceptedType)) {
    return json(415, { error: "Filinnholdet samsvarer ikke med bildeformatet" });
  }
  return { mimeType: mimeType as AcceptedType, imageBase64 };
}

export function createScorecardHandler(deps: HandlerDeps): (req: Request) => Promise<Response> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => {});
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function authenticate(req: Request): Promise<{ userId: string } | Response> {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json(401, { error: "Ingen autorisasjon" });
    const caller = await deps.authenticate(authHeader);
    return caller ?? json(401, { error: "Ugyldig sesjon" });
  }

  async function requireAdmin(req: Request): Promise<Response | null> {
    const caller = await authenticate(req);
    if (caller instanceof Response) return caller;
    let admin: boolean;
    try {
      admin = await deps.isAdmin(caller.userId);
    } catch {
      return json(500, { error: "Kunne ikke kontrollere tilgang" });
    }
    return admin ? null : json(403, { error: "Ingen admin-tilgang" });
  }

  async function importEnabled(): Promise<boolean | Response> {
    try {
      return await deps.isFeatureEnabled(IMPORT_FEATURE_FLAG);
    } catch {
      return json(500, { error: "Kunne ikke kontrollere funksjonsbryter" });
    }
  }

  /** The single OpenAI call shared by admin and user mode. No retries. */
  async function callModel(
    apiKey: string,
    model: string,
    price: ModelPrice,
    image: ImageInput,
    promptVersion: PromptVersion,
  ): Promise<{ response: Response; usage: Usage | null }> {
    const startedAt = now();
    let openaiRes: Response;
    try {
      openaiRes = await deps.fetch(OPENAI_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify(buildOpenAiRequest(model, image.mimeType, image.imageBase64, promptVersion)),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      log(`scorecard-analyze: openai ${timedOut ? "timeout" : "network error"}`);
      return {
        response: timedOut
          ? json(504, { error: "AI-tjenesten svarte ikke i tide" })
          : json(502, { error: "Kunne ikke nå AI-tjenesten" }),
        usage: null,
      };
    }

    let resBody: Record<string, unknown> | null = null;
    try {
      const parsed = await openaiRes.json();
      resBody = typeof parsed === "object" && parsed !== null ? parsed : null;
    } catch {
      resBody = null;
    }
    const usage = resBody?.usage ? buildUsage(resBody.usage, model, price, now() - startedAt) : null;
    const fail = (status: number, error: string) => ({ response: json(status, { error, usage }), usage });

    if (!openaiRes.ok || !resBody) {
      log(`scorecard-analyze: openai status ${openaiRes.status}`);
      return fail(
        502,
        openaiRes.status === 429
          ? "AI-tjenesten avviste kallet (kvote eller hastighetsgrense)"
          : openaiRes.status === 401
            ? "AI-tjenesten avviste nøkkelen"
            : `AI-tjenesten svarte med feil (${openaiRes.status})`,
      );
    }
    if (resBody.status !== "completed") return fail(502, "AI-svaret ble ufullstendig (for lang avlesning eller avbrutt)");

    const { text, refusal } = extractOutput(resBody);
    if (refusal) return fail(422, "AI-modellen avviste bildet");
    if (!text) return fail(502, "AI-svaret manglet innhold");

    let result: unknown;
    try {
      result = JSON.parse(text);
    } catch {
      return fail(502, "AI-svaret var ikke gyldig JSON");
    }
    return { response: json(200, { result, usage, promptVersion }), usage };
  }

  /** Admin lab: free model and prompt choice from the allowlist, behind SCORECARD_LAB_ENABLED. */
  async function handleAdmin(req: Request, body: Record<string, unknown>): Promise<Response> {
    if (body.action === "status") {
      const denied = await requireAdmin(req);
      if (denied) return denied;
      const pricing = parsePricing(deps.env("SCORECARD_MODEL_PRICING"));
      return json(200, {
        status: {
          enabled: deps.env("SCORECARD_LAB_ENABLED") === "true",
          hasApiKey: !!deps.env("OPENAI_API_KEY"),
          models: [...pricing].map(([model, price]) => ({ model, ...price })),
          promptVersions: Object.entries(PROMPT_VERSIONS).map(([id, p]) => ({ id, label: p.label })),
          defaultPromptVersion: DEFAULT_PROMPT_VERSION,
        },
      });
    }

    if (deps.env("SCORECARD_LAB_ENABLED") !== "true") {
      return json(503, { error: "AI-avlesning er slått av på serveren" });
    }
    const denied = await requireAdmin(req);
    if (denied) return denied;

    const apiKey = deps.env("OPENAI_API_KEY");
    const pricing = parsePricing(deps.env("SCORECARD_MODEL_PRICING"));
    if (!apiKey || pricing.size === 0) return json(503, { error: "AI-avlesning er ikke konfigurert" });

    const model = body.model;
    const price = typeof model === "string" ? pricing.get(model) : undefined;
    if (typeof model !== "string" || !price) return json(400, { error: "Modellen er ikke godkjent" });

    const promptVersion = body.promptVersion ?? DEFAULT_PROMPT_VERSION;
    if (!isPromptVersion(promptVersion)) return json(400, { error: "Ukjent instruksjonsversjon" });

    const image = readImage(body);
    if (image instanceof Response) return image;
    return (await callModel(apiKey, model, price, image, promptVersion)).response;
  }

  /**
   * Ordinary import: any signed-in user while the database flag is on. Model and prompt are fixed
   * by the server, and every reading counts against a per-user 24 h limit.
   */
  async function handleUser(req: Request, body: Record<string, unknown>): Promise<Response> {
    const caller = await authenticate(req);
    if (caller instanceof Response) return caller;
    const enabled = await importEnabled();
    if (enabled instanceof Response) return enabled;
    let allowed = false;
    try {
      allowed = enabled && (await deps.isImportAllowed(caller.userId));
    } catch {
      return json(500, { error: "Kunne ikke kontrollere tilgang" });
    }
    const limits = analysisLimits(deps.env);
    const limit = limits.user;

    if (body.action === "status") return json(200, { status: { enabled, allowed, dailyLimit: limit } });
    if (!enabled) return json(503, { error: "Import av gravlapp er slått av" });
    if (!allowed) return json(403, { error: "Du har ikke tilgang til import av gravlapp" });
    if (body.model !== undefined || body.promptVersion !== undefined) {
      return json(400, { error: "Modell og instruksjon velges av serveren" });
    }
    if (body.resultContract !== undefined && body.resultContract !== RESULT_CONTRACT) {
      return json(400, { error: "Ukjent resultatkontrakt" });
    }
    const promptVersion = body.resultContract === RESULT_CONTRACT ? USER_PROMPT_VERSION : LEGACY_USER_PROMPT_VERSION;

    const apiKey = deps.env("OPENAI_API_KEY");
    const model = deps.env("SCORECARD_USER_MODEL") || USER_DEFAULT_MODEL;
    const price = parsePricing(deps.env("SCORECARD_MODEL_PRICING")).get(model);
    if (!apiKey || !price) return json(503, { error: "AI-avlesning er ikke konfigurert" });

    const image = readImage(body);
    if (image instanceof Response) return image;

    let reservation: { allowed: boolean; id?: string; reason?: string };
    try {
      reservation = await deps.reserveAnalysis(caller.userId, model, promptVersion, limits);
    } catch {
      return json(500, { error: "Kunne ikke kontrollere forbruksgrensen" });
    }
    if (!reservation.allowed) {
      const [status, error] = (LIMIT_MESSAGES[reservation.reason ?? ""] ?? LIMIT_MESSAGES.user_limit)(limits);
      return json(status, { error });
    }

    const { response, usage } = await callModel(apiKey, model, price, image, promptVersion);
    if (usage && reservation.id) {
      await deps.recordAnalysisCost(reservation.id, usage.estimatedCostUsd).catch(() => log("scorecard-analyze: cost record failed"));
    }
    return response;
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

    try {
      if (req.method !== "POST") return json(405, { error: "Kun POST er støttet" });

      const declaredLength = Number(req.headers.get("content-length") ?? "0");
      if (declaredLength > MAX_BODY_BYTES) return json(413, { error: TOO_LARGE });
      const rawBody = await readBodyLimited(req, MAX_BODY_BYTES);
      if (rawBody === null) return json(413, { error: TOO_LARGE });

      let body: Record<string, unknown>;
      try {
        const parsed = JSON.parse(rawBody);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
        body = parsed;
      } catch {
        return json(400, { error: "Ugyldig forespørsel" });
      }

      return body.mode === "user" ? await handleUser(req, body) : await handleAdmin(req, body);
    } catch {
      log("scorecard-analyze: unexpected error");
      return json(500, { error: "Uventet feil" });
    }
  };
}
