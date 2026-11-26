// Turns dumped MCP tool definitions into ./servers/<server>/<tool>.ts wrappers (one tool per file), an index per server, and servers/catalog.json for search_tools.
// Usage: node mcp/runtime/generate.ts <defs.json> <policy.json>
//   defs.json:   [{ name: "mcp__Gmail__search_threads", description, input_schema }]
//   policy.json: { "mcp__Gmail__search_threads": "default" | "always_ask" | "always_allow" | "always_deny" }
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MCP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(MCP, "servers");

type Schema = { type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema; enum?: unknown[];
  anyOf?: Schema[]; oneOf?: Schema[]; description?: string; additionalProperties?: boolean | Schema; const?: unknown };
interface Def { name: string; description?: string; input_schema?: Schema }

// Verbs that only read. Anything else counts as a write, so an unknown verb is refused until allowed.
const READ = /^(get|list|search|read|query|count|aggregate|filter|download|export|find|show|fetch|describe|check|inspect|guide|artifact_query|git_namespaces|test-digital-products-connection|generate-business-names|generate-domain-names|graphql_schema|graphql_query|search_docs_chunks|run-analytics-query|wait_for_board_changes|web_fetch_vercel_url|issue_read|pull_request_read|actions_get|actions_list|generate_typescript_types)/;

const RESERVED = new Set(["break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null", "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield", "let", "static", "await"]);

export function oneLine(s = ""): string {
  const flat = s.replace(/\s+/g, " ").trim();
  const first = flat.match(/^(.+?[.!?])(\s|$)/)?.[1] ?? flat;
  return first.length > 160 ? `${first.slice(0, 157)}...` : first;
}

const ident = (s: string) => s.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ""));
const pascal = (s: string) => ident(s).replace(/^./, (c) => c.toUpperCase());
const prop = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

export function tsType(s: Schema | undefined, depth = 0): string {
  if (!s || depth > 6) return "unknown";
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  const alts = s.anyOf ?? s.oneOf;
  if (alts) return [...new Set(alts.map((a) => tsType(a, depth + 1)))].join(" | ");
  const t = Array.isArray(s.type) ? s.type : s.type ? [s.type] : s.properties ? ["object"] : [];
  if (t.length > 1) return t.map((x) => tsType({ ...s, type: x }, depth + 1)).join(" | ");
  switch (t[0]) {
    case "string": return "string";
    case "integer": case "number": return "number";
    case "boolean": return "boolean";
    case "null": return "null";
    case "array": return `Array<${tsType(s.items, depth + 1)}>`;
    case "object": {
      if (!s.properties || Object.keys(s.properties).length === 0) {
        const ap = s.additionalProperties;
        return ap && typeof ap === "object" ? `Record<string, ${tsType(ap, depth + 1)}>` : "Record<string, unknown>";
      }
      const req = new Set(s.required ?? []);
      const pad = "  ".repeat(depth + 1);
      const lines = Object.entries(s.properties).map(([k, v]) => {
        const doc = v.description ? `${pad}/** ${oneLine(v.description).replace(/\*\//g, "*\\/")} */\n` : "";
        return `${doc}${pad}${prop(k)}${req.has(k) ? "" : "?"}: ${tsType(v, depth + 1)};`;
      });
      return `{\n${lines.join("\n")}\n${"  ".repeat(depth)}}`;
    }
    default: return "unknown";
  }
}

function folder(server: string): string {
  return server.toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
const [defsPath, policyPath] = isMain ? process.argv.slice(2) : [];
if (defsPath) {
  const defs = JSON.parse(fs.readFileSync(defsPath, "utf8")) as Def[];
  const policy = JSON.parse(fs.readFileSync(policyPath, "utf8")) as Record<string, string>;
  const catalog: object[] = [];
  const perServer = new Map<string, string[]>();
  for (const d of defs.sort((a, b) => a.name.localeCompare(b.name))) {
    const [, server, tool] = d.name.split("__");
    const pol = policy[d.name] ?? "default";
    if (pol === "always_deny") continue;
    const dir = path.join(OUT, folder(server));
    fs.mkdirSync(dir, { recursive: true });
    const file = `${tool.replace(/-/g, "_")}.ts`;
    const base = ident(tool.replace(/^./, (c) => c.toLowerCase()));
    const fn = RESERVED.has(base) ? `${base}Tool` : base;
    const T = pascal(tool);
    const write = !READ.test(tool);
    const desc = oneLine(d.description) || "(no description)";
    const notes = [pol === "always_ask" ? "asks for approval in the connector settings" : "", write ? "can change data" : ""].filter(Boolean).join("; ");
    const src = `// ${server}.${tool}: ${desc.replace(/\n/g, " ")}${notes ? ` [${notes}]` : ""}
import { callMCPTool } from "../../client.ts";

export type ${T}Input = ${tsType(d.input_schema ?? { type: "object" })};

export function ${fn}(input: ${T}Input): Promise<unknown> {
  return callMCPTool("${server}", "${tool}", input);
}
`;
    fs.writeFileSync(path.join(dir, file), src);
    (perServer.get(server) ?? perServer.set(server, []).get(server)!).push(`export * from "./${file}";`);
    const props = d.input_schema?.properties ?? {};
    catalog.push({ server, tool, file: `servers/${folder(server)}/${file}`, fn, description: desc, policy: pol, write,
      params: Object.keys(props), required: d.input_schema?.required ?? [] });
  }
  for (const [server, lines] of perServer) fs.writeFileSync(path.join(OUT, folder(server), "index.ts"), `// ${server}: every tool wrapper, re-exported.\n${lines.join("\n")}\n`);
  fs.writeFileSync(path.join(OUT, "catalog.json"), JSON.stringify({ generated: new Date().toISOString().slice(0, 10), tools: catalog }, null, 1) + "\n");
  console.log(JSON.stringify({ servers: perServer.size, wrappers: catalog.length }));
}
