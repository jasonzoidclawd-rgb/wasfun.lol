import { beforeEach, describe, expect, test, vi } from "vitest";

const lookup = vi.hoisted(() => ({ result: { data: null, error: null } as { data: unknown; error: unknown } }));

vi.mock("../entitlements/server", () => ({
  createServiceClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => lookup.result }) }) }),
  }),
}));

import { resolveDeviceToken, resolveMemberDeviceToken } from "../devices/server";

beforeEach(() => {
  lookup.result = { data: null, error: null };
});

describe("resolveDeviceToken", () => {
  test("resolves a live device and null for an unknown or revoked one", async () => {
    lookup.result = { data: { id: "d1", user_id: "u1", revoked: false }, error: null };
    expect(await resolveDeviceToken("t")).toEqual({ deviceId: "d1", userId: "u1" });
    lookup.result = { data: { id: "d1", user_id: "u1", revoked: true }, error: null };
    expect(await resolveDeviceToken("t")).toBeNull();
    lookup.result = { data: null, error: null };
    expect(await resolveDeviceToken("t")).toBeNull();
  });

  test("an outage is lookup-failed, never an invalid token", async () => {
    lookup.result = { data: null, error: { message: "fetch failed" } };
    expect(await resolveDeviceToken("t")).toBe("lookup-failed");
    expect(await resolveMemberDeviceToken("t")).toBe("lookup-failed");
  });
});
