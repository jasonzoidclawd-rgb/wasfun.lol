// What sandboxed code imports: callMCPTool talks to the bridge over a Unix socket, plus retry and poll helpers so loops run in code, not in the conversation.
import net from "node:net";

export class MCPError extends Error {
  transient: boolean;
  constructor(message: string, transient = false) {
    super(message);
    this.transient = transient;
  }
}

function once(server: string, tool: string, input: unknown): Promise<unknown> {
  const sock = process.env.CODEMODE_SOCK;
  if (!sock) throw new MCPError("CODEMODE_SOCK is not set: run code with mcp/run, which starts the bridge");
  return new Promise((resolve, reject) => {
    const c = net.createConnection(sock);
    let buf = "";
    c.on("connect", () => c.write(JSON.stringify({ server, tool, input }) + "\n"));
    c.on("data", (d) => {
      buf += d;
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      c.end();
      const res = JSON.parse(buf.slice(0, nl)) as { ok: boolean; result?: unknown; error?: string; transient?: boolean };
      if (res.ok) resolve(res.result);
      else reject(new MCPError(res.error ?? "bridge error", Boolean(res.transient)));
    });
    c.on("error", (e) => reject(new MCPError(`bridge socket: ${e.message}`, true)));
  });
}

/** Calls one MCP tool. Results arrive with personal data already replaced by placeholders. */
export async function callMCPTool<T = unknown>(server: string, tool: string, input: unknown = {}): Promise<T> {
  return retry(() => once(server, tool, input), { attempts: 3, baseMs: 1000 }) as Promise<T>;
}

/** Retries transient failures with exponential backoff; other errors throw at once. */
export async function retry<T>(fn: () => Promise<T>, o: { attempts?: number; baseMs?: number } = {}): Promise<T> {
  const attempts = o.attempts ?? 3;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts || !(e instanceof MCPError && e.transient)) throw e;
      await sleep((o.baseMs ?? 1000) * 2 ** (i - 1));
    }
  }
}

/** Calls fn until `until` accepts its value or the timeout passes. Returns the accepted value. */
export async function poll<T>(fn: () => Promise<T>, o: { until: (v: T) => boolean; intervalMs?: number; timeoutMs?: number }): Promise<T> {
  const deadline = Date.now() + (o.timeoutMs ?? 300_000);
  for (;;) {
    const v = await fn();
    if (o.until(v)) return v;
    if (Date.now() + (o.intervalMs ?? 5000) > deadline) throw new MCPError("poll timed out");
    await sleep(o.intervalMs ?? 5000);
  }
}

/** Runs fn over items with at most `limit` calls in flight. */
export async function mapLimit<I, O>(items: I[], limit: number, fn: (item: I) => Promise<O>): Promise<O[]> {
  const out: O[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
