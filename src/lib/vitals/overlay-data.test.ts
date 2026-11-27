import { afterEach, expect, test, vi } from "vitest";
import { comparePatches, readOverlayData, taipeiDays, versionCounts } from "./overlay-data";

afterEach(() => { vi.unstubAllEnvs(); });

test("patches sort as numbers, newest first", () => {
  expect(["25.24", "26.5", "26.23", "26.22"].sort(comparePatches)).toEqual(["26.23", "26.22", "26.5", "25.24"]);
});

test("Taipei days end today, each a full UTC+8 day", () => {
  // 2026-11-27 01:00 Taipei is still 2026-11-26 in UTC.
  const days = taipeiDays(new Date("2026-11-26T17:00:00Z"), 3);
  expect(days.map((d) => d.day)).toEqual(["2026-11-25", "2026-11-26", "2026-11-27"]);
  expect(days[2]).toMatchObject({ start: "2026-11-26T16:00:00.000Z", end: "2026-11-27T16:00:00.000Z", partial: true });
  expect(days[0].partial).toBe(false);
});

test("devices without a version are counted, not dropped", () => {
  expect(versionCounts([{ overlay_version: "0.3.11" }, { overlay_version: "0.3.12" }, { overlay_version: "0.3.12" }, { overlay_version: null }, { overlay_version: " " }]))
    .toEqual([{ version: "0.3.12", devices: 2 }, { version: "not reported", devices: 2 }, { version: "0.3.11", devices: 1 }]);
});

test("without Supabase settings every number is a gap", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  const data = await readOverlayData(new Date("2026-11-27T00:00:00Z"));
  expect(data.status).toBe("not-connected");
  expect(data.games).toBeNull();
  expect(data.fields.every((f) => f.filled === null)).toBe(true);
  expect(data.days).toHaveLength(14);
});

test("reads exact counts, walks the patch list, pages devices, and leaves an unreadable count as a gap", async () => {
  const matches = ["26.23", "26.23", "26.22", "26.5"];
  const heads: string[] = [];
  const request = async (path: string, params: URLSearchParams, method = "GET") => {
    const table = path.replace("/rest/v1/", "");
    if (method === "HEAD") {
      const key = `${table}?${[...params].filter(([k]) => k !== "select").map(([k, v]) => `${k}=${v}`).join("&")}`;
      heads.push(key);
      if (key === "telemetry_participants?heals_on_teammates=not.is.null") throw new Error("down");
      if (key === "telemetry_participants?item_ids=neq.{}") return new Response(null); // no content-range
      const patch = params.get("patch")?.replace("eq.", "");
      const value = table === "telemetry_matches" && patch ? matches.filter((p) => p === patch).length
        : table === "telemetry_matches" && params.has("collected_at") ? (params.getAll("collected_at")[0] === "gte.2026-11-26T16:00:00.000Z" ? 2 : 0)
        : table === "telemetry_matches" && !params.has("source") && !params.has("contributor_slot") ? 4
        : 1;
      return new Response(null, { headers: { "content-range": `0-0/${value}` } });
    }
    if (table === "telemetry_matches") {
      const below = params.get("patch")?.replace("lt.", "");
      const next = [...new Set(matches)].sort(comparePatches).find((p) => !below || comparePatches(below, p) < 0);
      return Response.json(next ? [{ patch: next }] : []);
    }
    const offset = Number(params.get("offset"));
    if (table === "telemetry_batches") return Response.json([{ device_id: "a" }, { device_id: "b" }, { device_id: "a" }].slice(offset, offset + 2));
    if (table === "devices") return Response.json([{ overlay_version: "0.3.12" }, { overlay_version: "0.3.12" }, { overlay_version: null }].slice(offset, offset + 2));
    throw new Error(`unexpected ${table}`);
  };
  const data = await readOverlayData(new Date("2026-11-27T02:00:00Z"), request);
  expect(data.status).toBe("ok");
  expect(data.games).toBe(4);
  expect(data.byPatch).toEqual([{ patch: "26.23", games: 2 }, { patch: "26.22", games: 1 }, { patch: "26.5", games: 1 }]);
  expect(data.days.at(-1)).toEqual({ day: "2026-11-27", games: 2, partial: true });
  expect(data.days[0].games).toBe(0);
  expect(data.fields.find((f) => f.column === "heals_on_teammates")?.filled).toBeNull();
  expect(data.fields.find((f) => f.column === "item_ids")?.filled).toBeNull();
  expect(data.fields.find((f) => f.column === "champion_slug")?.filled).toBe(1);
  expect(data.uploaders).toBe(2);
  expect(data.versions).toEqual([{ version: "0.3.12", devices: 2 }, { version: "not reported", devices: 1 }]);
  expect(heads).toContain("telemetry_batches?status=eq.quarantined");
  expect(heads).toContain("telemetry_round_choices?shown_tiers=not.is.null");
});
