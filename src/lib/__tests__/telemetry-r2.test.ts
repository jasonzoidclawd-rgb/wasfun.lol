import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createR2Storage } from "../telemetry/r2";

// The upload route runs inside Next, whose patched fetch rebuilds any Request
// it is handed from that Request's body stream. A stream has no known length,
// so the PUT leaves chunked, with no Content-Length, and R2 answers some of
// those 411 (56 in production, 2026-11-10 to 2026-11-15). The store must
// therefore hand fetch the body itself, next to a URL.

const ENV = {
  R2_ACCOUNT_ID: "a".repeat(32),
  R2_ACCESS_KEY_ID: "b".repeat(32),
  R2_SECRET_ACCESS_KEY: "c".repeat(64),
  R2_BUCKET: "wasfun-telemetry",
};
const KEY = "batches/device/1-uuid.json";
const URL_OF_KEY = `https://${ENV.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${ENV.R2_BUCKET}/${KEY}`;

describe("R2 storage put", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  test("hands fetch a URL and the body itself, signed, never a Request", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    const body = JSON.stringify([{ gameHash: "ab".repeat(32) }]);

    await createR2Storage().put(KEY, body);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0];
    expect(typeof input).toBe("string");
    expect(input).toBe(URL_OF_KEY);
    expect(init?.method).toBe("PUT");
    // The very text, so its length is known and Content-Length is sent.
    expect(init?.body).toBe(body);
    const headers = new Headers(init?.headers);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=b{32}\//);
    expect(headers.get("x-amz-date")).toMatch(/^\d{8}T\d{6}Z$/);
  });

  test("tries again when the store is briefly unavailable, with a fresh signature", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    await createR2Storage().put(KEY, "[]");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [input, init] of fetchMock.mock.calls) {
      expect(input).toBe(URL_OF_KEY);
      expect(init?.body).toBe("[]");
    }
  });

  test("reports a refusal with its status and does not repeat it", async () => {
    fetchMock.mockResolvedValue(new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 }));

    await expect(createR2Storage().put(KEY, "[]")).rejects.toThrow(/^R2 put failed: 403 /);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("gives up after three tries when the store stays unavailable", async () => {
    fetchMock.mockImplementation(async () => new Response("down", { status: 500 }));

    await expect(createR2Storage().put(KEY, "[]")).rejects.toThrow(/^R2 put failed: 500 /);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
