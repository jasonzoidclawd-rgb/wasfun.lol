// Vercel.get_drain: Get a single drain by its ID, including its configuration, for the authenticated or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDrainInput = {
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDrain(input: GetDrainInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_drain", input);
}
