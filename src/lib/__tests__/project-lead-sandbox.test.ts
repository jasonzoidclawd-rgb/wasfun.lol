import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Red-team finding F3 (2026-11-27): the lead run may execute code it wrote
// (npm test, pytest) as Jason's user. Those commands must stay in Claude
// Code's sandbox, away from credentials and the network.
const script = readFileSync(path.join(process.cwd(), "deploy/mac-mini/project-lead.sh"), "utf8");
const settingsJson = /cat > "\$H\/bin\/lead-settings\.json" <<JSON\n([\s\S]*?)\nJSON\n/.exec(script)?.[1] ?? "";
const settings = JSON.parse(
  settingsJson.replaceAll("$HOME", "/h").replaceAll("$REPO", "/h/.wasfun-lead/repo").replaceAll("$H", "/h/.wasfun-lead"),
);
const allow = /\nALLOW="([\s\S]*?)"\n/.exec(script)?.[1].replaceAll("\\\n", "") ?? "";
const deny = /\nDENY="([\s\S]*?)"\n/.exec(script)?.[1].replaceAll("\\\n", "") ?? "";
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

  test("credentials are unreadable from Bash and from the file tools", () => {
    for (const p of ["/h/.config/gh", "/h/.ssh", "/h/Library/Keychains", "/h/.wasfun-lead/anthropic-key", "/h/.wasfun-lead/claude-token"]) {
      expect(settings.sandbox.filesystem.denyRead).toContain(p);
      expect(settings.permissions.deny.some((r: string) => r.startsWith(`Read(/${p}`))).toBe(true);
    }
  });

  test("file tools reach only the clone and run folder, never git config, hooks or settings", () => {
    const fileRules = allow.split(",").filter((r) => /^(Read|Edit|Write)\b/.test(r));
    expect(fileRules).toEqual(["Read(/$REPO/**)", "Read(/$RUN/**)", "Edit(/$REPO/**)", "Edit(/$RUN/**)"]);
    expect(deny).toContain("Edit(/$REPO/.git/**)");
    expect(deny).toContain("Edit(/$REPO/.claude/settings*)");
    for (const p of ["/h/.wasfun-lead/repo/.git/config", "/h/.wasfun-lead/repo/.git/hooks"]) {
      expect(settings.sandbox.filesystem.denyWrite).toContain(p);
    }
  });

  test("this script's own git never runs a hook, and stops on a changed clone config", () => {
    expect(script).toContain("GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null");
    const checks = [...script.matchAll(/^check_git_config$/gm)].map((m) => m.index ?? 0);
    expect(checks.length).toBe(2);
    expect(checks[0]).toBeLessThan(script.indexOf("git fetch -q --prune origin"));
    expect(checks[1]).toBeLessThan(script.indexOf("git checkout -q --detach origin/main 2>/dev/null"));
  });

  test("the run uses those settings and scrubs credentials from subprocess env", () => {
    expect(run).toContain('--settings "$H/bin/lead-settings.json"');
    expect(run).toContain("--setting-sources project \\");
    expect(script.slice(0, script.indexOf("claude -p \"$PROMPT\""))).toMatch(/CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1 \\\n\s*$/);
  });

  test("a branch carrying a local credential is refused before any push", () => {
    const scan = script.indexOf('git cat-file --batch | grep -aF "${secrets[@]}" >/dev/null');
    expect(scan).toBeGreaterThan(0);
    expect(scan).toBeLessThan(script.indexOf("git push -q origin"));
    expect(script).toContain('"$(gh auth token 2>/dev/null)"');
  });
});
