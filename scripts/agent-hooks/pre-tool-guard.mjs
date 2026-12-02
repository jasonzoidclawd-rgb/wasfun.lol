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

const MERGE = "Agents never merge: a merge to main deploys (AGENTS.md). The owner merges.";
const PUSH_MAIN = "Never push to main: every push to main ships (AGENTS.md). Push a claude/* branch and open a draft PR.";
const PUSH_ALL = "Never push every branch at once: it includes main (AGENTS.md).";
const STAGE_ALL = "Stage explicit paths, never everything at once (AGENTS.md).";

// The command words only: heredoc bodies and quoted strings are text (a commit
// message may quote a forbidden command), not commands. A seatbelt for honest
// mistakes, not a sandbox: `sh -c`, `$(...)` or a script file can still hide a
// command from it.
function segments(command) {
  const text = command
    .replace(/\\\n/g, " ")
    .replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "<<Q$3")
    .replace(/'[^']*'/g, "Q")
    .replace(/"(?:\\.|[^"\\])*"/g, "Q");
  return text.split(/\n|;|&&|\|\||\||&/).map((part) => part.trim().split(/\s+/).filter(Boolean));
}

function gitArgs(words) {
  // git [-C dir] [-c k=v] [--git-dir=...] <subcommand> args...
  let i = 1;
  while (i < words.length && words[i].startsWith("-")) i += words[i] === "-C" || words[i] === "-c" ? 2 : 1;
  return { sub: words[i], args: words.slice(i + 1) };
}

function judge(words, branch) {
  while (words.length && /^\w+=/.test(words[0])) words = words.slice(1); // VAR=x cmd
  if (words[0] === "gh") {
    const pr = words.indexOf("pr");
    if (pr > 0 && words.slice(pr + 1).includes("merge")) return MERGE;
    if (words[1] === "api" && words.some((w) => /\/merge$/.test(w))) return MERGE;
    return null;
  }
  if (words[0] !== "git") return null;
  const { sub, args } = gitArgs(words);
  if (sub === "push") {
    if (args.some((a) => a === "--all" || a === "--mirror")) return PUSH_ALL;
    const plain = args.filter((a) => !a.startsWith("-"));
    const refspecs = plain.slice(1); // plain[0] is the remote
    for (const spec of refspecs) {
      const dst = spec.replace(/^\+/, "").split(":").pop();
      if (dst === "main" || dst === "refs/heads/main") return PUSH_MAIN;
    }
    const current = refspecs.length === 0 || refspecs.every((r) => ["HEAD", "@", "+HEAD"].includes(r));
    if (current && branch === "main") return "Never push to main: this checkout is on main (AGENTS.md). Push a claude/* branch instead.";
    return null;
  }
  if (sub === "add") {
    for (const a of args) {
      if (["-A", "--all", "-u", "--update", ".", "./", ":/", "*", ":/*"].includes(a)) return STAGE_ALL;
      if (/^-[a-zA-Z]*[Au][a-zA-Z]*$/.test(a)) return STAGE_ALL;
    }
    return null;
  }
  if (sub === "commit") {
    if (args.some((a) => a === "--all" || /^-[a-zA-Z]*a[a-zA-Z]*$/.test(a))) {
      return "Stage explicit paths; `git commit -a` stages everything (AGENTS.md).";
    }
  }
  return null;
}

function currentBranch(cwd) {
  try {
    return execFileSync("git", ["-C", cwd || ".", "symbolic-ref", "--short", "-q", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/** The reason to refuse `command`, or null to let it through. */
export function refusal(command, branch = "") {
  if (/\b(?:mergePullRequest|enablePullRequestAutoMerge)\b/.test(command) && /\bgh\s+api\b/.test(command)) return MERGE;
  for (const words of segments(command)) {
    const reason = judge(words, branch);
    if (reason) return reason;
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
