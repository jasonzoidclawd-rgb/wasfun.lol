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

  describe("IPv6 callers", () => {
    const address = (ip: string) => clientAddress(request({ "x-real-ip": ip }));

    test("share one key across their /64, so rotating the host half buys nothing", () => {
      const key = address("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
      expect(key).toBe("2001:db8:1:2::/64");
      expect(address("2001:db8:1:2:1111:2222:3333:4444")).toBe(key);
      expect(address("2001:db8:1:2::1")).toBe(key);
      expect(address("2001:db8:1:3::1")).not.toBe(key);
    });

    test("compressed, zero-padded and upper-case spellings of one /64 give one key", () => {
      const key = address("2001:db8:0:0:1::1");
      expect(key).toBe("2001:db8:0:0::/64");
      expect(address("2001:DB8::5")).toBe(key);
      expect(address("2001:0db8:0000:0000:0000:0000:0000:0005")).toBe(key);
      expect(address("2001:db8::")).toBe(key);
      expect(address("::1")).toBe("0:0:0:0::/64");
      expect(address("::")).toBe("0:0:0:0::/64");
    });

    test("an IPv4-mapped address is the IPv4 address", () => {
      expect(address("::ffff:203.0.113.7")).toBe("203.0.113.7");
      expect(address("::FFFF:203.0.113.7")).toBe("203.0.113.7");
      expect(address("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
      expect(address("::ffff:cb00:7107")).toBe("203.0.113.7");
    });

    test("IPv4 and unparseable values are unchanged", () => {
      expect(address("203.0.113.7")).toBe("203.0.113.7");
      expect(address("not-an-ip")).toBe("not-an-ip");
    });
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

    test("folds an IPv6 caller to its /64", () => {
      vi.stubEnv("WASFUN_CLIENT_IP_HEADER", "cf-connecting-ip");
      expect(clientAddress(request({ "cf-connecting-ip": "2001:db8:1:2:aaaa::9" }))).toBe("2001:db8:1:2::/64");
    });
  });
});
