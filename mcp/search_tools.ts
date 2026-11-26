// search_tools: finds MCP tools by name or keyword from servers/catalog.json, so no tool definitions load upfront; read only the wrapper files it points to.
// Usage: node mcp/search_tools.ts <words...> [--detail name|description|full] [--server Gmail] [--limit 10]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MCP = path.dirname(fileURLToPath(import.meta.url));

export interface ToolEntry { server: string; tool: string; file: string; fn: string; description: string; policy: string; write: boolean; params: string[]; required: string[] }
export type Detail = "name" | "description" | "full";

export function loadCatalog(): ToolEntry[] {
  return (JSON.parse(fs.readFileSync(path.join(MCP, "servers", "catalog.json"), "utf8")) as { tools: ToolEntry[] }).tools;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ");

/** Every word must match the server, tool name or description; name hits rank first. */
export function searchTools(query: string, o: { server?: string; limit?: number; catalog?: ToolEntry[] } = {}): ToolEntry[] {
  const words = norm(query).split(" ").filter(Boolean);
  const rows = (o.catalog ?? loadCatalog()).filter((t) => !o.server || t.server.toLowerCase() === o.server.toLowerCase());
  return rows
    .map((t) => {
      const name = norm(`${t.server} ${t.tool}`);
      const desc = norm(t.description);
      if (!words.every((w) => name.includes(w) || desc.includes(w))) return undefined;
      return { t, score: words.reduce((s, w) => s + (name.includes(w) ? 3 : 0) + (desc.includes(w) ? 1 : 0), 0) };
    })
    .filter((x): x is { t: ToolEntry; score: number } => Boolean(x))
    .sort((a, b) => b.score - a.score || a.t.tool.localeCompare(b.t.tool))
    .slice(0, o.limit ?? 10)
    .map((x) => x.t);
}

export function render(t: ToolEntry, detail: Detail): string {
  const flags = [t.policy === "always_ask" ? "needs approval" : "", t.write ? "writes" : ""].filter(Boolean).join(", ");
  if (detail === "name") return `${t.server}.${t.tool}`;
  const line = `${t.server}.${t.tool}  ${t.file}${flags ? `  [${flags}]` : ""}\n    ${t.description}`;
  if (detail === "description") return line;
  return `${line}\n${fs.readFileSync(path.join(MCP, t.file), "utf8")}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const opt = (k: string) => {
    const i = args.indexOf(k);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const detail = (opt("--detail") ?? "description") as Detail;
  const server = opt("--server");
  const limit = Number(opt("--limit") ?? 10);
  const hits = searchTools(args.join(" "), { server, limit });
  console.log(hits.length ? hits.map((t) => render(t, detail)).join("\n") : "no tools match");
}
