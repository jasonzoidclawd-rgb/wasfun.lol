// Vercel.get_tld: Get the metadata for a specific TLD. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetTldInput = {
  /** Team ID to use for this operation. */
  teamId?: string;
  /** A valid TLD name */
  tld: string;
};

export function getTld(input: GetTldInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_tld", input);
}
