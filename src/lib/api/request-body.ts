// Bounded request-body readers. A self-hosted server has no platform body
// limit in front of it, so every route that reads a body picks its own cap
// and counts bytes as they stream in: a declared content-length alone is
// absent on chunked uploads.

/** Unauthenticated JSON bodies (device routes, invite redemption) are a few hundred bytes. */
export const SMALL_JSON_MAX_BYTES = 16_384;

export type BodyRead<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

/**
 * The body's bytes, refused with 413 past `maxBytes`. With `gzip` a
 * Content-Encoding: gzip body is inflated first and the cap counts the
 * inflated bytes, so a small compressed body cannot expand past it.
 */
export async function readBytesWithLimit(
  request: Request,
  maxBytes: number,
  options: { gzip?: boolean } = {},
): Promise<BodyRead<Uint8Array>> {
  const declaredHeader = request.headers.get("content-length");
  const declaredLength = declaredHeader ? Number(declaredHeader) : 0;
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, error: "body too large" };
  }

  if (!request.body) return { ok: true, value: new Uint8Array() };

  const encoding = request.headers.get("content-encoding")?.trim().toLowerCase();
  const stream =
    options.gzip && encoding === "gzip" ? request.body.pipeThrough(new DecompressionStream("gzip")) : request.body;
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: "body too large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "invalid request body" };
  }
  const all = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, value: all };
}

export async function readTextWithLimit(
  request: Request,
  maxBytes: number,
  options: { gzip?: boolean } = {},
): Promise<BodyRead<string>> {
  const read = await readBytesWithLimit(request, maxBytes, options);
  return read.ok ? { ok: true, value: new TextDecoder().decode(read.value) } : read;
}

/** The body parsed as JSON: 413 past `maxBytes`, 400 when it is not JSON. */
export async function readJsonWithLimit(
  request: Request,
  maxBytes: number = SMALL_JSON_MAX_BYTES,
): Promise<BodyRead<unknown>> {
  const text = await readTextWithLimit(request, maxBytes);
  if (!text.ok) return text;
  try {
    return { ok: true, value: JSON.parse(text.value) };
  } catch {
    return { ok: false, status: 400, error: "invalid JSON body" };
  }
}
