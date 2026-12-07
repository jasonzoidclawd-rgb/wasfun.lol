import { describe, expect, test } from "vitest";
import robots from "@/app/robots";

const disallow = [robots().rules].flat().flatMap((rule) => [rule.disallow ?? []].flat());

describe("robots.txt", () => {
  test("keeps crawlers off the router's page-data requests", () => {
    expect(disallow).toEqual(expect.arrayContaining(["/*?_rsc=", "/*&_rsc="]));
  });

  test("disallows account and admin under every language prefix", () => {
    expect(disallow).toEqual(expect.arrayContaining(["/account", "/admin", "/tr/account", "/zh-TW/admin"]));
  });

  test("writes no Host line: Bing's robots.txt tester reports it as an unsupported directive (2026-11-22)", () => {
    expect(robots().host).toBeUndefined();
  });

  test("never blocks the static assets pages need to render", () => {
    expect(disallow.some((path) => path.startsWith("/_next"))).toBe(false);
  });
});

describe("robots.txt AI crawlers", () => {
  const rules = [robots().rules].flat();
  const agentsOf = (rule: (typeof rules)[number]) => [rule.userAgent ?? []].flat();
  const blockedAgents = rules
    .filter((rule) => [rule.disallow ?? []].flat().includes("/"))
    .flatMap(agentsOf)
    .map((agent) => agent.toLowerCase());

  test("blocks crawlers that only collect model-training data", () => {
    for (const agent of ["GPTBot", "ClaudeBot", "CCBot", "Bytespider", "Applebot-Extended", "meta-externalagent", "Amazonbot"]) {
      expect(blockedAgents).toContain(agent.toLowerCase());
    }
  });

  test("lets Google-Extended in, so Gemini can ground answers on our pages (owner decision 2026-12-07)", () => {
    expect(blockedAgents).not.toContain("google-extended");
  });

  test("keeps search engines and user-triggered AI fetchers allowed, so answers can still cite and link us", () => {
    for (const agent of ["Googlebot", "Bingbot", "Applebot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-User", "Claude-SearchBot", "DuckAssistBot", "MistralAI-User", "*"]) {
      expect(blockedAgents).not.toContain(agent.toLowerCase());
    }
  });
});
