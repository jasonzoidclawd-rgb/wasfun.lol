#!/usr/bin/env node
// One pre-tool gate for every agent in this repo. Claude Code runs it from
// .claude/settings.json (PreToolUse, Bash) and Antigravity/agy from
// .agents/hooks.json (PreToolUse, run_command). It refuses the commands that
// AGENTS.md forbids an agent: merging a PR, pushing to main, and staging
// everything at once. The data publishers push to main from shell scripts, not
// through an agent, so this gate never sees them.
//
// stdin: Claude  {"tool_input": {"command": "..."}, "cwd": "..."}
//        agy     {"toolCall": {"name": "run_command", "args": {"CommandLine": "..."}}, "cwd": "..."}
// stdout: a refusal in the caller's own format, or nothing when allowed, so
// each tool's normal permission rules still apply. (agy reads `{}` as a deny
// and empty output as no decision: measured with agy 1.5.21 on 2026-12-02.)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RULES = [
  [/\bgh\s+pr\s+merge\b/, "Agents never merge: a merge to main deploys (AGENTS.md). The owner merges."],
  [/\bgh\s+api\b.*\/merge\b/, "Agents never merge: a merge to main deploys (AGENTS.md). The owner merges."],
  [/\bgit\b.*\bpush\b.*(?:\s|:|\/)main(?:\s|$)/, "Never push to main: every push to main ships (AGENTS.md). Push a claude/* branch and open a draft PR."],
  [/\bgit\b.*\bpush\b.*\s--(?:all|mirror)\b/, "Never push every branch at once: it includes main (AGENTS.md)."],
  [/\bgit\b.*\badd\b.*\s(?:-A|--all|\.|\*|:\/)(?:\s|$)/, "Stage explicit paths, never everything at once (AGENTS.md)."],
  [/\bgit\b.*\bcommit\b.*\s-[a-zA-Z]*a[a-zA-Z]*(?:\s|$)/, "Stage explicit paths; `git commit -a` stages everything (AGENTS.md)."],
  [/\bgit\b.*\bcommit\b.*\s--all\b/, "Stage explicit paths; `git commit --all` stages everything (AGENTS.md)."],
];

function currentBranch(cwd) {
  try {
    return execFileSync("git", ["-C", cwd || ".", "rev-parse", "--abbrev-ref", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/** The reason to refuse `command`, or null to let it through. */
export function refusal(command, branch = "") {
  // One shell command line can hold several commands; judge each one.
  for (const part of command.split(/\n|;|&&|\|\||\|/)) {
    const cmd = ` ${part.trim()} `;
    for (const [re, reason] of RULES) if (re.test(cmd)) return reason;
    // `git push` or `git push origin` with no refspec pushes the current branch.
    if (branch === "main" && /\bgit\b.*\bpush\b(?:\s+(?:-\S+|origin))*\s*$/.test(cmd.trimEnd())) {
      return "Never push to main: this checkout is on main (AGENTS.md). Push a claude/* branch instead.";
    }
  }
  return null;
}

function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    process.exit(0);
  }
  const agy = Boolean(input.toolCall);
  const command = agy ? input.toolCall?.args?.CommandLine : input.tool_input?.command;
  const reason = typeof command === "string" ? refusal(command, currentBranch(input.cwd)) : null;
  if (!reason) return;
  if (agy) {
    process.stdout.write(JSON.stringify({ decision: "deny", reason }));
  } else {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
      }),
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
