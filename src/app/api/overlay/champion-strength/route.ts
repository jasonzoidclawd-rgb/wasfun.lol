import { createChampionStrengthDeps, handleChampionStrength } from "@/lib/api/champion-strength";

export async function GET(request: Request): Promise<Response> {
  return handleChampionStrength(request, createChampionStrengthDeps());
}
