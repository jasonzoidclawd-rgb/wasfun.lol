// Vercel.invalidate_by_tags: Marks a cache tag as stale, causing cache entries associated with that tag to be revalidated in the background on the next request. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type InvalidateByTagsInput = {
  projectIdOrName: string;
  requestBody?: {
    tags: Array<string> | string;
    target?: "production" | "preview";
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function invalidateByTags(input: InvalidateByTagsInput): Promise<unknown> {
  return callMCPTool("Vercel", "invalidate_by_tags", input);
}
