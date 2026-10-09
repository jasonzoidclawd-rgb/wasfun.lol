import { NextResponse } from "next/server";
import {
  PUBLIC_RESOURCES,
  ATTRIBUTION,
  API_INDEX_COPY,
  CORS_HEADERS,
  CACHE_HEADERS,
} from "@/lib/api/public-catalog";
import { SITE_URL } from "@/lib/site";

/**
 * Self-documenting index for the public Data API. Lists every endpoint so
 * third-party developers can discover the surface without separate docs.
 */
export async function GET(): Promise<Response> {
  const endpoints = Object.fromEntries(
    Object.keys(PUBLIC_RESOURCES).map((resource) => [
      resource,
      `${SITE_URL}/api/v1/${resource}`,
    ]),
  );

  return NextResponse.json(
    {
      ...ATTRIBUTION,
      version: "v1",
      // Provider-conditional: champion statistics are served only while arammayhem.com is the provider.
      description: API_INDEX_COPY.description,
      endpoints,
      attributionExample: API_INDEX_COPY.attributionExample,
    },
    { headers: { ...CORS_HEADERS, ...CACHE_HEADERS } },
  );
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
