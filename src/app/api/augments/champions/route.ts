import { createAugmentChampionsDeps, handleAugmentChampions } from "@/lib/api/augment-champions";

export async function GET(request: Request): Promise<Response> {
  return handleAugmentChampions(request, createAugmentChampionsDeps());
}
