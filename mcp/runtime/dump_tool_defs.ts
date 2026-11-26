// Asks a headless Claude Code (which holds the connector auth) to copy its MCP tool definitions to JSON, a chunk of tools at a time.
// Usage: node mcp/runtime/dump_tool_defs.ts <plan.json> <out.json>
// plan.json: { "chunks": [{ "server": "Gmail", "tools": ["mcp__Gmail__get_thread", ...], "all": [every known tool name] }] }
// The copy is made by a model, so the generated types are labelled "copied by a model, unverified" until checked.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { claudeBaseArgs } from "./dispatch.ts";

interface Chunk { server: string; tools: string[]; all: string[] }

function run(chunk: Chunk, allKnown: string[]): Promise<unknown[]> {
  const disallowed = allKnown.filter((n) => !chunk.tools.includes(n));
  const prompt =
    "List every tool available to you whose name starts with mcp__. Output one JSON array and nothing else (no code fence). " +
    'Each item: {"name": exact tool name, "description": the tool description copied verbatim, "input_schema": the tool input JSON schema copied verbatim}.';
  const args = [
    "-p", prompt,
    "--system-prompt", "You export tool definitions. Never call a tool. Output only JSON.",
    ...claudeBaseArgs({ model: process.env.CODEMODE_DUMP_MODEL ?? "haiku" }),
    "--max-turns", "1",
    "--disallowedTools", ...disallowed, ...serverPrefixesToHide(chunk.server),
  ];
  return new Promise((resolve, reject) => {
    const p = spawn("claude", args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("close", (code) => {
      try {
        const o = JSON.parse(out);
        const text: string = String(o.result ?? "").trim().replace(/^```(json)?/, "").replace(/```$/, "");
        const arr = JSON.parse(text);
        resolve(arr.filter((t: { name?: string }) => t.name && chunk.tools.includes(t.name)));
      } catch (e) {
        reject(new Error(`chunk ${chunk.server} ${chunk.tools[0]}: exit ${code}: ${(e as Error).message}`));
      }
    });
  });
}

// Session-control servers are never wrapped; hide them from the exporter so its context stays small.
function serverPrefixesToHide(_server: string): string[] {
  return ["mcp__claude-code-remote", "mcp__claude-in-chrome", "mcp__hearthbot"];
}

const [planPath, outPath] = process.argv.slice(2);
const plan = JSON.parse(fs.readFileSync(planPath, "utf8")) as { chunks: Chunk[] };
const allKnown = [...new Set(plan.chunks.flatMap((c) => c.tools))];
const results: unknown[] = [];
const failures: string[] = [];
const queue = plan.chunks.filter((c) => !(c as Chunk & { skip?: boolean }).skip);
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try {
        results.push(...(await run(c, allKnown)));
      } catch (e) {
        failures.push((e as Error).message);
      }
    }
  }),
);
fs.writeFileSync(outPath, JSON.stringify(results, null, 1));
const got = new Set(results.map((r) => (r as { name: string }).name));
const missing = allKnown.filter((n) => !got.has(n));
console.log(JSON.stringify({ tools_expected: allKnown.length, tools_copied: got.size, missing, failures }, null, 1));
