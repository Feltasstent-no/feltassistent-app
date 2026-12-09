import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { createScorecardHandler } from "./handler.ts";

/*
 * Reads a Megalink/Kongsberg scorecard image with the OpenAI Responses API.
 * Admin mode (default): the scorecard lab; model and prompt chosen from the allowlist.
 * User mode (body.mode = "user"): ordinary import for signed-in users allowed by
 * scorecard_import_is_allowed (flag app_feature_flags.scorecard_import + DEV tester allowlist);
 * fixed model and prompt, per-user and global daily limits.
 * Does not write images or results; only the usage counter in scorecard_analysis_usage.
 *
 * Secrets:
 *   SCORECARD_LAB_ENABLED      "true" to allow admin lab analysis (kill switch, anything else = off)
 *   OPENAI_API_KEY             OpenAI key
 *   SCORECARD_MODEL_PRICING    JSON allowlist + prices in USD per 1M tokens:
 *                              {"<model>":{"input":1.00,"cachedInput":0.05,"output":5.00}}
 *   SCORECARD_USER_MODEL       optional; user-mode model (must be in the allowlist), default gpt-6.1-terra
 *   SCORECARD_USER_DAILY_LIMIT optional; readings per user per 24 h in user mode (1-200), default 20
 *   SCORECARD_GLOBAL_DAILY_LIMIT optional; readings across all users per 24 h (1-2000), default 60
 *   SCORECARD_GLOBAL_DAILY_USD   optional; estimated USD across all users per 24 h (0-500], default 5
 * Access in user mode also requires scorecard_import_is_allowed (DEV tester allowlist).
 */

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const adminClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(
  createScorecardHandler({
    env: (name) => Deno.env.get(name),
    fetch,
    authenticate: async (authHeader) => {
      const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
      const { data, error } = await userClient.auth.getUser();
      return error || !data.user ? null : { userId: data.user.id };
    },
    isAdmin: async (userId) => {
      const { data, error } = await adminClient.from("app_admins").select("user_id").eq("user_id", userId).maybeSingle();
      if (error) throw new Error("admin lookup failed");
      return !!data;
    },
    isFeatureEnabled: async (key) => {
      const { data, error } = await adminClient.from("app_feature_flags").select("enabled").eq("key", key).maybeSingle();
      if (error) throw new Error("flag lookup failed");
      return data?.enabled === true;
    },
    isImportAllowed: async (userId) => {
      const { data, error } = await adminClient.rpc("scorecard_import_is_allowed", { p_user: userId });
      if (error) throw new Error("access lookup failed");
      return data === true;
    },
    reserveAnalysis: async (userId, model, promptVersion, limits) => {
      const { data, error } = await adminClient.rpc("scorecard_analysis_reserve_user", {
        p_user_id: userId,
        p_model: model,
        p_prompt_version: promptVersion,
        p_user_limit: limits.user,
        p_global_limit: limits.global,
        p_global_usd: limits.globalUsd,
      });
      if (error || typeof data !== "object" || data === null) throw new Error("reserve failed");
      const r = data as { allowed?: unknown; id?: unknown; reason?: unknown };
      return {
        allowed: r.allowed === true,
        id: typeof r.id === "string" ? r.id : undefined,
        reason: typeof r.reason === "string" ? r.reason : undefined,
      };
    },
    recordAnalysisCost: async (id, estimatedCostUsd) => {
      const { error } = await adminClient
        .from("scorecard_analysis_usage")
        .update({ estimated_cost_usd: estimatedCostUsd })
        .eq("id", id);
      if (error) throw new Error("cost update failed");
    },
    log: (message) => console.error(message),
  }),
);
