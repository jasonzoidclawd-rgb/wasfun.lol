import { createChampionRatesDeps, handleChampionRates } from "@/lib/api/champion-rates";

export async function GET(request: Request): Promise<Response> {
  return handleChampionRates(request, createChampionRatesDeps());
}
