import { createClient } from "@supabase/supabase-js";
import { describe, expect, test, vi } from "vitest";
import { supabaseServiceFetch, supabaseServiceHeaders } from "./service-auth";

const secret = "sb_secret_dummy_for_unit_tests";

describe("Supabase service key headers", () => {
  test("uses apikey alone for modern keys and preserves legacy Bearer", () => {
    expect(supabaseServiceHeaders(secret)).toEqual({ apikey: secret });
    expect(supabaseServiceHeaders("legacy-fixture")).toEqual({
      apikey: "legacy-fixture", Authorization: "Bearer legacy-fixture",
    });
  });

  test("preserves genuine user authentication and other headers", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("[]"));
    const send = supabaseServiceFetch(secret, fetcher);
    const headers = new Headers({ apikey: secret, Authorization: "Bearer user-jwt-fixture", Prefer: "count=exact" });
    await send("https://supabase.example.invalid/rest/v1/items", { headers });
    expect(fetcher.mock.calls[0]?.[1]?.headers).toBe(headers);
  });

  test("the real SDK forwards modern credentials correctly for REST and Auth admin", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) =>
      new Response(String(input).includes("/auth/v1/") ? '{"users":[]}' : "[]", {
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createClient("https://supabase.example.invalid", secret, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: supabaseServiceFetch(secret, fetcher) },
    });
    expect((await client.from("items").select()).error).toBeNull();
    expect((await client.auth.admin.listUsers()).error).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, init] of fetcher.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get("apikey")).toBe(secret);
      expect(headers.has("Authorization")).toBe(false);
    }
  });
});
