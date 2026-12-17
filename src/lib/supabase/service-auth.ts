/** Server-only service authorization. Modern keys are not access-token JWTs. */
export function supabaseServiceHeaders(key: string): Record<string, string> {
  return key.startsWith("sb_secret_")
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };
}

/** The SDK may default Authorization to the project key when no session exists. */
export function supabaseServiceFetch(key: string, fetcher: typeof fetch = fetch): typeof fetch {
  if (!key.startsWith("sb_secret_")) return fetcher;
  return (input, init) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (headers.get("Authorization") !== `Bearer ${key}`) return fetcher(input, init);
    headers.delete("Authorization");
    if (!headers.has("apikey")) headers.set("apikey", key);
    return fetcher(input, { ...init, headers });
  };
}
