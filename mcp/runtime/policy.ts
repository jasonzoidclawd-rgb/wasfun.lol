// Decides whether the bridge may run a call: connector permission settings first, then the read/write guard.
export interface Entry { server: string; tool: string; policy: string; write: boolean }

// A read-only check for SQL tools: one statement, starting with SELECT/WITH/EXPLAIN, with no write keyword anywhere.
export function isReadOnlySql(q: unknown): boolean {
  if (typeof q !== "string") return false;
  const s = q.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").trim().replace(/;\s*$/, "");
  return /^(select|with|explain)\b/i.test(s) && !s.includes(";") &&
    !/\b(insert|update|delete|merge|alter|drop|create|grant|revoke|truncate|copy|call|do|vacuum|refresh|reindex|comment|security|set\s+role)\b/i.test(s);
}

/** Returns why a call is refused, or undefined when it may run. */
export function refusal(e: Entry | undefined, key: string, input: unknown, allowAsk: Set<string>, allowWrite: Set<string>): string | undefined {
  if (!e) return `unknown tool ${key}: search with node mcp/search_tools.ts`;
  if (e.policy === "always_deny") return `${key} is blocked in the connector settings`;
  if (e.policy === "always_ask" && !allowAsk.has(key)) {
    return `${key} asks for approval in the connector settings; call it in the conversation, or the owner adds it to mcp/policy.json allow_ask`;
  }
  const sqlRead = e.tool === "execute_sql" && isReadOnlySql((input as { query?: unknown })?.query);
  if (e.write && !sqlRead && !allowWrite.has(key)) return `${key} can change data; rerun with mcp/run --allow-write ${key}`;
  return undefined;
}
