// Vercel.get_domain_config: Get the DNS configuration for a domain, including its nameservers, for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainConfigInput = {
  /** The name of the domain. */
  domain: string;
  /** The project id or name that will be associated with the domain. */
  projectIdOrName?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** When true, the response will only include the nameservers assigned directly to the specified domain. */
  strict?: "true" | "false";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDomainConfig(input: GetDomainConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_config", input);
}
