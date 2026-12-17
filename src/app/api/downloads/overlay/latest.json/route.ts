import { createOverlayDownloadDeps } from "@/lib/api/deps";
import { handleOverlayManifest } from "@/lib/api/downloads";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return handleOverlayManifest(request, createOverlayDownloadDeps());
}
