// Minimal structural client type so this file also type-checks when imported by the Node test harness.
// deno-lint-ignore no-explicit-any
type SupabaseClient = { from(table: string): any; rpc(fn: string, args?: Record<string, unknown>): any };

// Database-backed DfsSyncStore for one job run (service role). Shapes mirror src/lib/dfs/server/sync-job.ts.
// Never stores shooter names, HTML or other participants; only metadata, counts and the beta user's own rows.

type Row = Record<string, unknown>;

const iso = (v: unknown): string | null => (typeof v === "string" && v ? new Date(v).toISOString() : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export function createDfsStore(db: SupabaseClient, jobId: string, clock: () => Date) {
  const nowIso = () => clock().toISOString();
  const eventIds = new Map<string, string>();
  // Calendar is saved before planning; the planner must see the state from BEFORE this run (new events, changed counts).
  const before = new Map<string, { registrationCount: number | null; firstSeenAt: string | null }>();

  async function eventUuid(externalEventId: string): Promise<string | null> {
    const cached = eventIds.get(externalEventId);
    if (cached) return cached;
    const data = must(await db.from("dfs_events").select("id").eq("external_event_id", externalEventId).maybeSingle(), "event") as Row | null;
    const id = str(data?.id);
    if (id) eventIds.set(externalEventId, id);
    return id;
  }

  return {
    async loadControl() {
      const s = must(await db.from("dfs_integration_settings").select("*").eq("id", 1).maybeSingle(), "settings") as Row | null;
      if (!s) {
        return { integrationEnabled: false, backgroundEnabled: false, pausedUntil: null, blockedUntil: null, samlagIds: [], time: "NextThirtyDays", maxRequestsPerRun: 1, maxSeriousErrors: 1 };
      }
      return {
        integrationEnabled: s.integration_enabled === true,
        backgroundEnabled: s.background_sync_enabled === true,
        pausedUntil: iso(s.auto_paused_until),
        blockedUntil: iso(s.blocked_until),
        samlagIds: Array.isArray(s.pilot_samlag_ids) ? (s.pilot_samlag_ids as string[]) : [],
        time: String(s.time_horizon ?? "NextThirtyDays"),
        maxRequestsPerRun: num(s.max_requests_per_run) ?? 1,
        maxSeriousErrors: num(s.max_serious_errors) ?? 1,
      };
    },

    async loadBetaUsers() {
      const beta = must(await db.from("dfs_beta_users").select("user_id").eq("enabled", true), "beta") as Row[];
      const ids = beta.map((b) => String(b.user_id));
      if (!ids.length) return [];
      const prefs = must(await db.from("dfs_user_preferences").select("user_id, samlag_ids, organizer_filter, auto_sync").in("user_id", ids), "prefs") as Row[];
      const profiles = must(await db.from("profiles").select("id, full_name, club_name, shooter_class, dfs_shooter_id").in("id", ids), "profiles") as Row[];
      const prefBy = new Map(prefs.map((p) => [String(p.user_id), p]));
      const profBy = new Map(profiles.map((p) => [String(p.id), p]));
      return ids.map((userId) => {
        const p = prefBy.get(userId);
        const pr = profBy.get(userId);
        return {
          userId,
          profile: { fullName: str(pr?.full_name), club: str(pr?.club_name), className: str(pr?.shooter_class), dfsShooterId: str(pr?.dfs_shooter_id) },
          samlagIds: Array.isArray(p?.samlag_ids) ? (p!.samlag_ids as string[]) : [],
          organizerFilter: Array.isArray(p?.organizer_filter) ? (p!.organizer_filter as string[]) : [],
          autoSync: p ? p.auto_sync !== false : false,
          consented: !!p,
        };
      });
    },

    async loadEventStates(externalEventIds: string[]) {
      const known = externalEventIds.filter((id) => before.has(id));
      if (!known.length) return [];
      const uuids = (await Promise.all(known.map(eventUuid))).filter((x): x is string => !!x);
      const days = uuids.length ? (must(await db.from("dfs_event_days").select("event_id, day_index, day_date, last_checked_at, status, last_attempt_at").in("event_id", uuids), "days") as Row[]) : [];
      return known.map((externalEventId) => {
        const id = eventIds.get(externalEventId);
        const b = before.get(externalEventId)!;
        return {
          externalEventId,
          registrationCount: b.registrationCount,
          firstSeenAt: b.firstSeenAt,
          days: days.filter((d) => d.event_id === id).map((d) => ({ dayIndex: Number(d.day_index), date: str(d.day_date), lastCheckedAt: iso(d.last_checked_at), status: str(d.status), lastAttemptAt: iso(d.last_attempt_at) })),
        };
      });
    },

    async ownEventIds(userIds: string[]) {
      if (!userIds.length) return [];
      const rows = must(await db.from("dfs_registrations").select("external_event_id").in("user_id", userIds).not("external_event_id", "is", null), "own") as Row[];
      return [...new Set(rows.map((r) => String(r.external_event_id)))];
    },

    async reserveRequest(kind: string, ref: { externalEventId: string | null; dayIndex: number | null }) {
      const r = must(await db.rpc("dfs_reserve_request", { p_job_id: jobId, p_kind: kind, p_event: ref.externalEventId, p_day: ref.dayIndex }), "reserve") as Row | null;
      if (r?.ok === true && r.request_id != null) return { ok: true as const, requestId: String(r.request_id) };
      const reason = ["budget", "interval", "blocked", "paused", "disabled", "lock_lost"].includes(String(r?.reason)) ? String(r?.reason) : "disabled";
      return { ok: false as const, reason, waitMs: Math.max(0, Math.min(num(r?.wait_ms) ?? 0, 60_000)) };
    },

    async completeRequest(requestId: string, result: { status: number | null; outcome: string; bytes: number; durationMs: number }) {
      must(await db.from("dfs_request_log").update({ status_code: result.status, outcome: result.outcome, bytes: result.bytes, duration_ms: Math.round(result.durationMs) }).eq("id", Number(requestId)), "complete");
    },

    async saveCalendar(events: Row[], samlagIds: string[]) {
      if (!events.length) return;
      const ids = events.map((e) => String(e.externalEventId));
      const existing = must(await db.from("dfs_events").select("id, external_event_id, registration_count, previous_registration_count, first_seen_at, samlag_ids").in("external_event_id", ids), "events") as Row[];
      const byId = new Map(existing.map((e) => [String(e.external_event_id), e]));
      for (const e of existing) before.set(String(e.external_event_id), { registrationCount: num(e.registration_count), firstSeenAt: iso(e.first_seen_at) });
      const now = nowIso();
      const rows = events.map((e) => {
        const old = byId.get(String(e.externalEventId));
        const count = num(e.registrationCount);
        const oldCount = old ? num(old.registration_count) : null;
        return {
          external_event_id: String(e.externalEventId),
          name: str(e.name),
          organizer: str(e.organizer),
          event_type: str(e.type),
          start_date: str(e.startDate),
          end_date: str(e.endDate),
          deadline_date: str(e.deadlineDate),
          deadline_time: str(e.deadlineTime),
          registration_count: count,
          previous_registration_count: old && oldCount !== count ? oldCount : old ? num(old.previous_registration_count) : null,
          canceled: e.canceled === true,
          info_url: str(e.infoUrl),
          registration_url: str(e.registrationUrl),
          samlag_ids: [...new Set([...(Array.isArray(old?.samlag_ids) ? (old!.samlag_ids as string[]) : []), ...samlagIds])],
          last_seen_at: now,
          updated_at: now,
        };
      });
      const saved = must(await db.from("dfs_events").upsert(rows, { onConflict: "external_event_id" }).select("id, external_event_id"), "save events") as Row[];
      for (const s of saved) eventIds.set(String(s.external_event_id), String(s.id));
    },

    async markCanceled(externalEventIds: string[]) {
      const regs = must(
        await db.from("dfs_registrations").select("id, user_id, last_observed_at").in("external_event_id", externalEventIds).neq("observation_state", "event_canceled"),
        "canceled regs",
      ) as Row[];
      if (!regs.length) return 0;
      must(await db.from("dfs_registrations").update({ observation_state: "event_canceled" }).in("id", regs.map((r) => r.id)), "mark canceled");
      const observedAt = nowIso();
      must(
        await db.from("dfs_registration_changes").upsert(
          regs.map((r) => ({ user_id: r.user_id, registration_id: r.id, kind: "event_canceled", summary: "Stevnet er merket som avlyst i terminlisten. Ingenting er slettet.", observed_at: observedAt })),
          { onConflict: "registration_id,kind,observed_at", ignoreDuplicates: true },
        ),
        "canceled changes",
      );
      return regs.length;
    },

    async saveDays(externalEventId: string, days: { index: number; date: string | null; exercise: string | null }[]) {
      const id = await eventUuid(externalEventId);
      if (!id || !days.length) return;
      const rows = days.filter((d) => d.index >= 0 && d.index <= 30).map((d) => ({ event_id: id, day_index: d.index, day_date: d.date, exercise: d.exercise, updated_at: nowIso() }));
      must(await db.from("dfs_event_days").upsert(rows, { onConflict: "event_id,day_index" }), "save days");
    },

    async saveDayStatus(externalEventId: string, dayIndex: number, status: string, info: { fingerprint: string | null; relays: number; slots: number; entered: number; issue: string | null }) {
      const id = await eventUuid(externalEventId);
      if (!id || dayIndex < 0 || dayIndex > 30) return;
      const now = nowIso();
      const row: Row = { event_id: id, day_index: dayIndex, status, last_attempt_at: now, last_issue: info.issue, updated_at: now };
      if (status === "examined") Object.assign(row, { last_checked_at: now, layout_fingerprint: info.fingerprint, relays: info.relays, slots: info.slots, entered: info.entered });
      must(await db.from("dfs_event_days").upsert(row, { onConflict: "event_id,day_index" }), "day status");
    },

    async loadRegistrations(userId: string, externalEventId: string) {
      const rows = must(await db.from("dfs_registrations").select("*").eq("user_id", userId).eq("external_event_id", externalEventId), "regs") as Row[];
      return rows.map((r) => ({
        id: String(r.id),
        key: String(r.registration_key),
        externalEventId: str(r.external_event_id),
        eventName: str(r.event_name),
        organizer: str(r.organizer),
        eventInfoUrl: null,
        sourceUrl: null,
        exerciseId: str(r.exercise_id),
        exercise: str(r.exercise),
        date: str(r.day_date),
        time: str(r.start_time),
        relayOrder: num(r.relay_order) ?? 0,
        relayOfficialNumber: num(r.relay_official_number),
        targetNumber: num(r.target_number),
        className: str(r.class_name),
        club: str(r.club),
        shooterName: "",
        match: String(r.match_kind),
        matchReason: String(r.match_reason ?? ""),
        classMismatch: r.class_mismatch === true,
        status: r.user_status === "confirmed" ? "confirmed" : "unconfirmed",
        lastObservedAt: iso(r.last_observed_at)!,
        lastConfirmedAt: r.user_status === "confirmed" ? iso(r.user_status_at) : null,
        missingFromLatest: r.observation_state === "possibly_missing",
        supersededBy: null,
        observationState: String(r.observation_state),
        userStatus: String(r.user_status),
      }));
    },

    async saveRegistrations(userId: string, rows: Row[], changes: { key: string; kind: string; fields: string[]; summary: string }[]) {
      const idByKey = new Map<string, string>();
      if (rows.length) {
        const payload = await Promise.all(
          rows.map(async (r) => ({
            user_id: userId,
            registration_key: String(r.key),
            event_id: r.externalEventId ? await eventUuid(String(r.externalEventId)) : null,
            external_event_id: str(r.externalEventId),
            event_name: str(r.eventName),
            organizer: str(r.organizer),
            exercise_id: str(r.exerciseId),
            exercise: str(r.exercise),
            day_date: str(r.date),
            start_time: str(r.time),
            relay_order: num(r.relayOrder),
            relay_official_number: num(r.relayOfficialNumber),
            target_number: num(r.targetNumber),
            class_name: str(r.className),
            club: str(r.club),
            match_kind: String(r.match),
            match_reason: str(r.matchReason),
            class_mismatch: r.classMismatch === true,
            observation_state: String(r.observationState),
            last_observed_at: String(r.lastObservedAt),
          })),
        );
        const saved = must(await db.from("dfs_registrations").upsert(payload, { onConflict: "user_id,registration_key" }).select("id, registration_key"), "save regs") as Row[];
        for (const s of saved) idByKey.set(String(s.registration_key), String(s.id));
      }
      const missing = changes.map((c) => c.key).filter((k) => !idByKey.has(k));
      if (missing.length) {
        const found = must(await db.from("dfs_registrations").select("id, registration_key").eq("user_id", userId).in("registration_key", missing), "change regs") as Row[];
        for (const f of found) idByKey.set(String(f.registration_key), String(f.id));
      }
      const observedAt = nowIso();
      const changeRows = changes
        .filter((c) => idByKey.has(c.key))
        .map((c) => ({ user_id: userId, registration_id: idByKey.get(c.key), kind: c.kind, fields: c.fields, summary: c.summary.slice(0, 500), observed_at: observedAt }));
      if (changeRows.length) must(await db.from("dfs_registration_changes").upsert(changeRows, { onConflict: "registration_id,kind,observed_at", ignoreDuplicates: true }), "save changes");
    },

    async setBlocked(untilIso: string, cause: string) {
      must(await db.rpc("dfs_set_blocked", { p_until: untilIso, p_cause: cause.slice(0, 200) }), "blocked");
    },

    async recordSeriousError(cause: string) {
      const paused = must(await db.rpc("dfs_record_serious_error", { p_cause: cause.slice(0, 200) }), "serious");
      return { paused: paused === true };
    },

    async clearSeriousErrors() {
      must(await db.from("dfs_integration_settings").update({ consecutive_serious_errors: 0 }).eq("id", 1), "clear errors");
    },

    async progress(p: Record<string, number | string | null>) {
      must(
        await db.from("dfs_sync_jobs").update({
          requests_made: p.requestsMade,
          events_identified: p.eventsIdentified,
          days_examined: p.daysExamined,
          days_pending: p.daysPending,
          own_found: p.ownFound,
          own_changed: p.ownChanged,
          errors: p.errors,
          partial_events: p.partialEvents,
          last_error: p.lastError,
        }).eq("id", jobId),
        "progress",
      );
    },
  };
}
