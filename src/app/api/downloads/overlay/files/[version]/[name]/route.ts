import { createOverlayDownloadDeps } from "@/lib/api/deps";
import { handleOverlayReleaseFile } from "@/lib/api/downloads";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ version: string; name: string }> },
): Promise<Response> {
  const { version, name } = await params;
  return handleOverlayReleaseFile(request, createOverlayDownloadDeps(), version, name);
}
