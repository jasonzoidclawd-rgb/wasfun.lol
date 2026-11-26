// Vercel.restore_redirects: Restores the provided redirects in the staging version to the value in the production version. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RestoreRedirectsInput = {
  projectId: string;
  requestBody?: {
    name?: string;
    /** The redirects to restore. */
    redirects: Array<string>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function restoreRedirects(input: RestoreRedirectsInput): Promise<unknown> {
  return callMCPTool("Vercel", "restore_redirects", input);
}
