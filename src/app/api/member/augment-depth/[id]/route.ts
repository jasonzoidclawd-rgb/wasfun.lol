import { createMemberDepthDeps, handleMemberDepth } from "@/lib/api/member-depth";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleMemberDepth("augment", (await params).id, request, createMemberDepthDeps());
}
