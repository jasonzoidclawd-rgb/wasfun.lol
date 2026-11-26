// Vercel.assign_alias: Creates a new alias for the deployment resolved from the given deployment or alias ID or URL. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AssignAliasInput = {
  /** The deployment or alias ID or URL to assign from */
  id: string;
  requestBody: {
    /** The alias we want to assign to the deployment defined in the URL */
    alias?: string;
    redirect?: string | null;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function assignAlias(input: AssignAliasInput): Promise<unknown> {
  return callMCPTool("Vercel", "assign_alias", input);
}
