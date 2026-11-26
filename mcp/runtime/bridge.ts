// Host-side half of code mode: listens on a Unix socket for calls from sandboxed code, enforces the permission policy, swaps placeholders back into the input, dispatches the call, and placeholders the result.
// Usage: node mcp/runtime/bridge.ts <socket path>   (mcp/run starts and stops it)
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultStateDir, dispatch, DispatchError, fullToolName } from "./dispatch.ts";
import { Vault } from "./pii.ts";
import { refusal, type Entry } from "./policy.ts";

const MCP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATE = defaultStateDir();

const catalog = JSON.parse(fs.readFileSync(path.join(MCP, "servers", "catalog.json"), "utf8")) as { tools: Entry[] };
const byKey = new Map(catalog.tools.map((t) => [`${t.server}.${t.tool}`, t]));
const policyFile = path.join(MCP, "policy.json");
const ownerPolicy = fs.existsSync(policyFile) ? (JSON.parse(fs.readFileSync(policyFile, "utf8")) as { allow_ask?: string[] }) : {};
const allowAsk = new Set(ownerPolicy.allow_ask ?? []);
const allowWrite = new Set((process.env.CODEMODE_ALLOW_WRITE ?? "").split(",").filter(Boolean));
const hide = catalog.tools.map((t) => fullToolName(t.server, t.tool)).concat(["mcp__claude-code-remote", "mcp__claude-in-chrome", "mcp__hearthbot"]);
const vault = new Vault(path.join(STATE, "pii-vault.json"));
const log = (o: object) => fs.appendFileSync(path.join(STATE, "calls.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...o }) + "\n", { mode: 0o600 });

// Claude Code hands MCP results over as text blocks; return parsed JSON when the text is JSON.
function normalize(raw: unknown): unknown {
  let v = raw;
  if (Array.isArray(v) && v.every((b) => b && typeof b === "object" && "type" in b)) {
    const texts = v.filter((b) => b.type === "text").map((b) => b.text as string);
    v = texts.length === 1 ? texts[0] : texts.join("\n");
  }
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }
  return v;
}

async function handle(line: string): Promise<object> {
  const { server, tool, input } = JSON.parse(line) as { server: string; tool: string; input: unknown };
  const key = `${server}.${tool}`;
  const e = byKey.get(key);
  const realInput = vault.detokenize(input ?? {});
  const why = refusal(e, key, realInput, allowAsk, allowWrite);
  if (why) {
    log({ tool: key, ok: false, refused: why });
    return { ok: false, error: why };
  }
  try {
    const r = await dispatch(fullToolName(server, tool), realInput, hide, STATE);
    const before = { ...vault.counts };
    const result = vault.tokenize(normalize(r.raw));
    vault.save();
    const pii = Object.fromEntries(Object.entries(vault.counts).map(([k, n]) => [k, n - before[k as keyof typeof before]]));
    log({ tool: key, ok: true, ms: r.ms, cost_usd: r.costUsd, raw_bytes: JSON.stringify(r.raw).length, placeholders: pii });
    return { ok: true, result };
  } catch (err) {
    const transient = err instanceof DispatchError && err.transient;
    log({ tool: key, ok: false, error: String((err as Error).message).slice(0, 200) });
    return { ok: false, error: vault.tokenizeString((err as Error).message), transient };
  }
}

const sock = process.argv[2];
if (fs.existsSync(sock)) fs.rmSync(sock);
net.createServer((c) => {
  let buf = "";
  c.on("data", async (d) => {
    buf += d;
    const nl = buf.indexOf("\n");
    if (nl < 0) return;
    const reply = await handle(buf.slice(0, nl)).catch((e) => ({ ok: false, error: String(e.message) }));
    c.end(JSON.stringify(reply) + "\n");
  });
  c.on("error", () => {});
}).listen(sock, () => {
  fs.chmodSync(sock, 0o600);
  process.stdout.write("ready\n");
});
