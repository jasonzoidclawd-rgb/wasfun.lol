// Vercel.get_domain_availability: Check whether a domain is available for registration. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainAvailabilityInput = {
  /** A valid domain name */
  domain: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDomainAvailability(input: GetDomainAvailabilityInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_availability", input);
}
