import { afterEach, describe, expect, test, vi } from "vitest";
import { clientAddress } from "@/lib/api/rate-limit";

const request = (headers: Record<string, string>) => new Request("http://test.local", { headers });

describe("clientAddress", () => {
  test("prefers the addresses Vercel sets over a client-sent x-forwarded-for", () => {
    expect(clientAddress(request({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "2.2.2.2" }))).toBe("2.2.2.2");
    expect(clientAddress(request({ "x-forwarded-for": "1.1.1.1", "x-vercel-forwarded-for": "3.3.3.3" }))).toBe("3.3.3.3");
  });

  test("falls back to the first x-forwarded-for entry, then unknown", () => {
    expect(clientAddress(request({ "x-forwarded-for": "4.4.4.4, 10.0.0.1" }))).toBe("4.4.4.4");
    expect(clientAddress(request({}))).toBe("unknown");
  });

  describe("on a self-hosted server (WASFUN_CLIENT_IP_HEADER set)", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    test("reads only the named header, so client-sent Vercel headers cannot pick the key", () => {
      vi.stubEnv("WASFUN_CLIENT_IP_HEADER", "cf-connecting-ip");
      expect(clientAddress(request({
        "cf-connecting-ip": "5.5.5.5",
        "x-vercel-forwarded-for": "6.6.6.6",
        "x-real-ip": "7.7.7.7",
        "x-forwarded-for": "8.8.8.8",
      }))).toBe("5.5.5.5");
      expect(clientAddress(request({ "x-vercel-forwarded-for": "6.6.6.6" }))).toBe("unknown");
    });
  });
});
