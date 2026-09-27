import { readFileSync } from "node:fs";
import path from "node:path";

/** When Riot published a patch (data/internal/patch-metadata.json), or undefined. Never throws. */
export function patchStartOf(patch: string): string | undefined {
  try {
    const meta = JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", "patch-metadata.json"), "utf-8")) as {
      patches?: { version: string; publishedAt?: string }[];
    };
    return meta.patches?.find((p) => p.version === patch)?.publishedAt;
  } catch {
    return undefined;
  }
}
