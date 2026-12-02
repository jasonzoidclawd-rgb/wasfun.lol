import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";

// scripts/agent-hooks/pre-tool-guard.mjs is the one pre-tool gate Claude Code
// (.claude/settings.json) and Antigravity (.agents/hooks.json) both run. Each
// tool sends a different payload and reads a different answer, so every case
// goes through the real script in both formats.
const GUARD = path.join(process.cwd(), "scripts/agent-hooks/pre-tool-guard.mjs");
const OUTSIDE_GIT = "/"; // no branch, so only the command text decides

function run(payload: object): string {
  return execFileSync("node", [GUARD], { input: JSON.stringify(payload), encoding: "utf8" });
}
const claude = (command: string) => run({ tool_input: { command }, cwd: OUTSIDE_GIT });
const agy = (command: string) => run({ toolCall: { name: "run_command", args: { CommandLine: command } }, cwd: OUTSIDE_GIT });

const REFUSED = [
  "gh pr merge 123 --squash",
  "gh -R o/r pr merge 1",
  "gh pr --repo o/r merge 1",
  "gh api -X PUT repos/o/r/pulls/5/merge",
  "git push origin main",
  "git push -u origin HEAD:main",
  "git push origin HEAD:refs/heads/main",
  "git push origin +main",
  "git -C /tmp/x push origin main",
  "git push --all origin",
  "git add -A",
  "git add --all",
  "git add .",
  "git add -- ./",
  "git add -u",
  "git add -Av",
  "git add src && git add .",
  "git commit -am 'wip'",
  "git commit --all -m x",
];
const ALLOWED = [
  "git push -u origin claude/project-thread-965pgf",
  "git push origin claude/main-menu-fix",
  "git fetch origin main && git merge --no-edit FETCH_HEAD",
  "git checkout --no-track -B claude/x origin/main",
  "git add src/lib/foo.ts .agents/hooks.json",
  "git commit -m 'Explain the main change'",
  "git commit --amend --no-edit",
  "gh pr create --draft --base main",
  "npm test",
  // quoted text and heredoc bodies are not commands
  'git commit -m "Publishers push to main fast-forward only"',
  'grep -n "gh pr merge" deploy',
  "git commit -q -F - <<'EOF'\nAgents never gh pr merge or git push origin main.\nEOF",
  "echo git push origin main",
];

describe("agent pre-tool guard", () => {
  test.each(REFUSED)("refuses %s for both agents", (command) => {
    const c = JSON.parse(claude(command));
    expect(c.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(c.hookSpecificOutput.permissionDecisionReason).toMatch(/AGENTS\.md/);
    const a = JSON.parse(agy(command));
    expect(a.decision).toBe("deny");
    expect(a.reason).toMatch(/AGENTS\.md/);
  });

  // Empty output is "no decision" for both tools; agy reads `{}` as a deny.
  test.each(ALLOWED)("prints nothing for %s", (command) => {
    expect(claude(command)).toBe("");
    expect(agy(command)).toBe("");
  });

  test("a bare push is refused only when the checkout is on main", () => {
    const repo = mkdtempSync(path.join(tmpdir(), "guard-"));
    try {
      execFileSync("git", ["init", "-q", "-b", "main", repo]);
      const onMain = (command: string) => run({ tool_input: { command }, cwd: repo });
      expect(JSON.parse(onMain("git push")).hookSpecificOutput.permissionDecisionReason).toMatch(/on main/);
      expect(JSON.parse(onMain("git push -u origin HEAD")).hookSpecificOutput.permissionDecision).toBe("deny");
      expect(claude("git push")).toBe(""); // outside a repo: no branch to push
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  test("both agents' hook files run this script", () => {
    const claudeSettings = JSON.parse(readFileSync(".claude/settings.json", "utf8"));
    const claudeCmds = claudeSettings.hooks.PreToolUse.filter((h: { matcher: string }) => h.matcher === "Bash")
      .flatMap((h: { hooks: { command: string }[] }) => h.hooks.map((x) => x.command));
    expect(claudeCmds.join("\n")).toContain("scripts/agent-hooks/pre-tool-guard.mjs");
    // agy runs hooks from the folder holding hooks.json, hence `../`.
    const agyHooks = JSON.parse(readFileSync(".agents/hooks.json", "utf8"));
    const agyCmds = Object.values(agyHooks).flatMap((spec) =>
      (spec as { PreToolUse: { matcher: string; hooks: { command: string }[] }[] }).PreToolUse.filter(
        (g) => g.matcher === "run_command",
      ).flatMap((g) => g.hooks.map((x) => x.command)),
    );
    expect(agyCmds.join("\n")).toContain("../scripts/agent-hooks/pre-tool-guard.mjs");
  });
});

describe("every workflow job runs on the Mini's self-hosted runners", () => {
  // The Actions budget is spent: a GitHub-hosted job would queue forever or bill.
  const dir = path.join(process.cwd(), ".github/workflows");
  const files = execFileSync("ls", [dir], { encoding: "utf8" }).split("\n").filter((f) => /\.ya?ml$/.test(f));
  test.each(files)("%s", (file) => {
    const lines = readFileSync(path.join(dir, file), "utf8").split("\n").filter((l) => /^\s+runs-on:/.test(l));
    expect(lines.length, file).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line, file).toMatch(/self-hosted/);
      expect(line, file).toMatch(/macOS/);
      expect(line, file).toMatch(/wasfun-ci/);
      expect(line, file).not.toMatch(/ubuntu|windows-latest|macos-latest/);
    }
  });
});
