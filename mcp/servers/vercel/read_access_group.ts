// Vercel.read_access_group: Get an access group by ID or name for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ReadAccessGroupInput = {
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function readAccessGroup(input: ReadAccessGroupInput): Promise<unknown> {
  return callMCPTool("Vercel", "read_access_group", input);
}
