/**
 * Whether this browser holds a Supabase session, read from its auth cookie
 * (@supabase/ssr writes it readable by the page, possibly split into .0/.1
 * chunks, as "base64-" + base64url JSON). Display only: the header uses it to
 * say "signed in" without a network call, and every gate stays server-side.
 */
export type SessionHint = { signedIn: boolean; initial: string | null };

const AUTH_COOKIE = /^sb-.+-auth-token(?:\.(\d+))?$/;

function decodeSession(raw: string): { user?: { email?: string; user_metadata?: Record<string, unknown> } } | null {
  try {
    const text = raw.startsWith("base64-")
      ? new TextDecoder().decode(
          Uint8Array.from(atob(raw.slice(7).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
        )
      : raw;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function readSessionHint(cookieHeader: string): SessionHint {
  const chunks: [number, string][] = [];
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const match = AUTH_COOKIE.exec(part.slice(0, eq).trim());
    if (!match) continue;
    let value = part.slice(eq + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      // keep it as written
    }
    if (value) chunks.push([match[1] === undefined ? -1 : Number(match[1]), value]);
  }
  if (chunks.length === 0) return { signedIn: false, initial: null };
  const session = decodeSession(chunks.sort((a, b) => a[0] - b[0]).map(([, v]) => v).join(""));
  const meta = session?.user?.user_metadata ?? {};
  const name = [meta.full_name, meta.name, session?.user?.email].find((v): v is string => typeof v === "string" && v.trim() !== "");
  return { signedIn: true, initial: name ? Array.from(name.trim())[0].toUpperCase() : null };
}
