import { AwsClient } from "aws4fetch";

// Cloudflare R2 via its S3-compatible API. Server-only (never import into a
// client bundle). $0: R2's first 10 GB and all egress are free.

export interface R2Storage {
  put(key: string, body: ArrayBuffer | string, contentType?: string): Promise<void>;
  /** The object's text, or null when there is no such object. */
  get(key: string): Promise<string | null>;
}

// A write is tried this many times while the store answers 5xx or 429. The
// overlay keeps a refused batch and sends it again later, so a few quick
// tries are enough and the upload is not held open for long.
const PUT_ATTEMPTS = 3;
const PUT_RETRY_MS = 150;

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

function readConfig(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function createR2Storage(): R2Storage {
  const config = readConfig();
  if (!config) {
    // Fail loudly at call time, not import time, so unconfigured local/dev
    // environments still build and run everything except actual uploads.
    const unconfigured = async (): Promise<never> => {
      throw new Error(
        "R2 is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET",
      );
    };
    return { put: unconfigured, get: unconfigured };
  }

  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  const endpoint = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}`;

  return {
    async put(key, body, contentType = "application/json") {
      const url = `${endpoint}/${key}`;
      for (let attempt = 1; ; attempt++) {
        // Sign, then send the body itself next to the URL. aws4fetch's own
        // fetch hands over a Request; inside a route handler Next's patched
        // fetch rebuilds that Request from its body stream, whose length is
        // unknown, so the PUT left chunked with no Content-Length and R2
        // answered some of them 411. Each try is signed afresh.
        const signed = await client.sign(url, { method: "PUT", body, headers: { "content-type": contentType } });
        const response = await fetch(signed.url, { method: "PUT", headers: signed.headers, body });
        if (response.ok) return;
        const failure = `R2 put failed: ${response.status} ${await response.text()}`;
        const unavailable = response.status >= 500 || response.status === 429;
        if (!unavailable || attempt === PUT_ATTEMPTS) throw new Error(failure);
        await new Promise((resolve) => setTimeout(resolve, PUT_RETRY_MS * attempt));
      }
    },
    async get(key) {
      const response = await client.fetch(`${endpoint}/${key}`);
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`R2 get failed: ${response.status}`);
      return response.text();
    },
  };
}
