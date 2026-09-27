import { createSynergyDeps, handleSynergy } from "@/lib/api/synergy";

export async function GET(request: Request): Promise<Response> {
  return handleSynergy(request, createSynergyDeps());
}
