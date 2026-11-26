// Runs one MCP tool call through a headless Claude Code, which holds the connector auth; hooks pin the exact input and capture the raw result before any model sees it.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// In a Claude Code cloud session the connectors live in the session's MCP config file.
// Claude Code reads it itself; this code only passes the path along and never opens it.
export function sessionMcpConfig(): string | undefined {
  if (process.env.CODEMODE_MCP_CONFIG) return process.env.CODEMODE_MCP_CONFIG;
  try {
    const f = fs.readdirSync("/tmp").find((n) => /^mcp-config-cse_[A-Za-z0-9]+\.json$/.test(n));
    return f ? path.join("/tmp", f) : undefined;
  } catch {
    return undefined;
  }
}

export function claudeBaseArgs(o: { model?: string } = {}): string[] {
  const args = ["--model", o.model ?? process.env.CODEMODE_MODEL ?? "haiku", "--output-format", "json", "--tools", "",
    "--setting-sources", "project", "--no-session-persistence"];
  const cfg = sessionMcpConfig();
  if (cfg) args.push("--strict-mcp-config", "--mcp-config", cfg);
  return args;
}

// Full tool name as the headless Claude Code sees it.
// Cloud session config: mcp__<Server>__<tool>. A local claude.ai login: mcp__claude_ai_<Server>__<tool>.
export function fullToolName(server: string, tool: string): string {
  const map = process.env.CODEMODE_TOOL_PREFIX ? (JSON.parse(process.env.CODEMODE_TOOL_PREFIX) as Record<string, string>) : {};
  if (map[server]) return `${map[server]}${tool}`;
  return sessionMcpConfig() ? `mcp__${server}__${tool}` : `mcp__claude_ai_${server}__${tool}`;
}

export interface DispatchResult { raw: unknown; costUsd: number; ms: number }

export class DispatchError extends Error {
  transient: boolean;
  constructor(message: string, transient: boolean) {
    super(message);
    this.transient = transient;
  }
}

export async function dispatch(fullName: string, input: unknown, hide: string[], stateDir: string): Promise<DispatchResult> {
  const started = Date.now();
  const callDir = fs.mkdtempSync(path.join(stateDir, "call-"));
  fs.chmodSync(callDir, 0o700);
  try {
    fs.writeFileSync(path.join(callDir, "req.json"), JSON.stringify({ tool: fullName, input }), { mode: 0o600 });
    const hook = (f: string) => [{ hooks: [{ type: "command", command: `node ${path.join(HERE, "hooks", f)} ${callDir}` }] }];
    const settings = {
      hooks: { PreToolUse: hook("pre.mjs"), PostToolUse: hook("post.mjs"), PostToolUseFailure: hook("failure.mjs") },
    };
    fs.writeFileSync(path.join(callDir, "settings.json"), JSON.stringify(settings));
    const args = [
      "-p", `Call ${fullName} once.`,
      "--system-prompt", "You are a dispatcher. Call the one tool you are told to call, exactly once, with input {}. The system fills in the real input. After it returns, reply DONE and nothing else.",
      ...claudeBaseArgs(),
      "--settings", path.join(callDir, "settings.json"),
      "--allowedTools", fullName,
      "--max-turns", "3",
      "--disallowedTools", ...hide.filter((n) => n !== fullName),
    ];
    const { code, stdout } = await new Promise<{ code: number | null; stdout: string }>((resolve) => {
      const p = spawn("claude", args, { cwd: callDir, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      const timer = setTimeout(() => p.kill("SIGTERM"), Number(process.env.CODEMODE_CALL_TIMEOUT_MS ?? 120_000));
      p.on("close", (c) => {
        clearTimeout(timer);
        resolve({ code: c, stdout: out });
      });
    });
    let costUsd = 0;
    try {
      costUsd = Number(JSON.parse(stdout).total_cost_usd ?? 0);
    } catch {
      /* no JSON summary */
    }
    const rawFile = path.join(callDir, "raw.json");
    const errFile = path.join(callDir, "error.json");
    if (fs.existsSync(rawFile)) {
      return { raw: JSON.parse(fs.readFileSync(rawFile, "utf8")), costUsd, ms: Date.now() - started };
    }
    if (fs.existsSync(errFile)) {
      const err = String(JSON.parse(fs.readFileSync(errFile, "utf8")));
      throw new DispatchError(`tool error: ${err.slice(0, 500)}`, /timeout|ECONN|429|50[234]|rate/i.test(err));
    }
    throw new DispatchError(`dispatcher did not call the tool (exit ${code})`, true);
  } finally {
    fs.rmSync(callDir, { recursive: true, force: true });
  }
}

export function defaultStateDir(): string {
  const d = process.env.CODEMODE_STATE_DIR ?? path.join(os.homedir(), ".wasfun-codemode");
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
}
