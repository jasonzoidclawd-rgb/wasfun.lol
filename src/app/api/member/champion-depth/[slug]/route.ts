import { createMemberDepthDeps, handleMemberDepth } from "@/lib/api/member-depth";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  return handleMemberDepth("champion", (await params).slug, request, createMemberDepthDeps());
}
