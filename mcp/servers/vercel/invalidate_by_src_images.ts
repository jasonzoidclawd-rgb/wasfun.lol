// Vercel.invalidate_by_src_images: Marks a source image as stale, causing its corresponding transformed images to be revalidated in the background on the next request. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type InvalidateBySrcImagesInput = {
  projectIdOrName: string;
  requestBody?: {
    srcImages: Array<string>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function invalidateBySrcImages(input: InvalidateBySrcImagesInput): Promise<unknown> {
  return callMCPTool("Vercel", "invalidate_by_src_images", input);
}
