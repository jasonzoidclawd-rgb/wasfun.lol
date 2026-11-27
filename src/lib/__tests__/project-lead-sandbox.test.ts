import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Red-team finding F3 (2026-11-27): the lead run may execute code it wrote
// (npm test, pytest) as Jason's user. Those commands must stay in Claude
// Code's sandbox, away from credentials and the network.
const script = readFileSync(path.join(process.cwd(), "deploy/mac-mini/project-lead.sh"), "utf8");
const settingsJson = /cat > "\$H\/bin\/lead-settings\.json" <<JSON\n([\s\S]*?)\nJSON\n/.exec(script)?.[1] ?? "";
const settings = JSON.parse(settingsJson.replaceAll("$HOME", "/h").replaceAll("$H", "/h/.wasfun-lead"));
const run = script.slice(script.indexOf("claude -p"), script.indexOf("> \"$RUN/claude.json\""));

describe("project lead run sandbox", () => {
  test("Bash runs sandboxed with no way out and no network", () => {
    expect(settings.sandbox).toMatchObject({
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      autoAllowBashIfSandboxed: false,
      network: { allowedDomains: [] },
    });
    expect(settings.sandbox.excludedCommands).toBeUndefined();
  });

  test("credentials are unreadable from Bash", () => {
    for (const p of ["/h/.config/gh", "/h/.ssh", "/h/Library/Keychains", "/h/.wasfun-lead/anthropic-key", "/h/.wasfun-lead/claude-token"]) {
      expect(settings.sandbox.filesystem.denyRead).toContain(p);
    }
  });

  test("the run uses those settings and scrubs credentials from subprocess env", () => {
    expect(run).toContain('--settings "$H/bin/lead-settings.json"');
    expect(script.slice(0, script.indexOf("claude -p \"$PROMPT\""))).toMatch(/CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1 \\\n\s*$/);
  });

  test("a branch carrying a local credential is refused before any push", () => {
    const scan = script.indexOf('grep -qF "${secrets[@]}"');
    expect(scan).toBeGreaterThan(0);
    expect(scan).toBeLessThan(script.indexOf("git push -q origin"));
    expect(script).toContain('"$(gh auth token 2>/dev/null)"');
  });
});
