import { describe, expect, test } from "vitest";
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
});
