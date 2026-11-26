// Vercel.list_supported_tlds: Get a list of TLDs supported by Vercel [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListSupportedTldsInput = {
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listSupportedTlds(input: ListSupportedTldsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_supported_tlds", input);
}
