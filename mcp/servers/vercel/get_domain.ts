// Vercel.get_domain: Get information for a single domain in an account or team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainInput = {
  /** The name of the domain. */
  domain: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDomain(input: GetDomainInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain", input);
}
