import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
// @ts-ignore generated bundle of src/lib/dfs/server (scripts/build-dfs-edge-core.mjs)
import { checkSchedulerSecret, fetchDfsDocument, handleSchedulerHeartbeat, runSyncJob, SCHEDULER_SECRET_HEADER } from "./core.js";
import { createDfsStore } from "./store.ts";

// P3-A.4.2 DFS Beta central job. Gateway JWT check is off (verify_jwt = false); this function authenticates itself:
// admin session for manual / live_test, dedicated DFS_SCHEDULER_SECRET (edge env only) for the external heartbeat.
// All switches, budget, interval and lock are enforced in the database; this function never bypasses them.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const MAX_RUN_MS = 120_000;
const LOCK_TTL_SECONDS = 300;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function resolveHost(host: string): Promise<string[]> {
  const results = await Promise.allSettled([Deno.resolveDns(host, "A"), Deno.resolveDns(host, "AAAA")]);
  if (results.every((r) => r.status === "rejected")) throw new Error("dns");
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    if (req.method !== "POST") return json({ error: "Kun POST" }, 405);
    const body = await req.json().catch(() => null);
    const trigger = body?.trigger;
    if (trigger !== "manual" && trigger !== "live_test" && trigger !== "scheduled") return json({ error: "Ugyldig trigger" }, 400);

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    if (trigger === "scheduled") {
      const auth = await checkSchedulerSecret(req.headers.get(SCHEDULER_SECRET_HEADER), Deno.env.get("DFS_SCHEDULER_SECRET"), [serviceKey, anonKey]);
      if (auth === "not_configured") return json({ error: "Scheduler er ikke konfigurert" }, 503);
      if (auth === "missing") return json({ error: "Ingen autorisasjon" }, 401);
      if (auth !== "ok") return json({ error: "Ingen tilgang" }, 403);
    }

    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const deps = {
      db,
      createStore: createDfsStore,
      fetchDocument: (target: string, kind: string) => fetchDfsDocument({ fetch, resolveHost, now: () => new Date() }, target, kind),
      now: () => new Date(),
      sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, Math.min(ms, 60_000)))),
      maxRunMs: MAX_RUN_MS,
      lockTtlSeconds: LOCK_TTL_SECONDS,
    };

    if (trigger === "scheduled") {
      const r = await handleSchedulerHeartbeat(deps);
      return json(r.body, r.status);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Ingen autorisasjon" }, 401);
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: { user }, error } = await userClient.auth.getUser();
    if (error || !user) return json({ error: "Ugyldig sesjon" }, 401);
    const { data: admin } = await db.from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!admin) return json({ error: "Ingen admin-tilgang" }, 403);

    const r = await runSyncJob(deps, trigger, user.id, null);
    return json(r.body, r.status);
  } catch {
    return json({ error: "Synk feilet" }, 500);
  }
});
