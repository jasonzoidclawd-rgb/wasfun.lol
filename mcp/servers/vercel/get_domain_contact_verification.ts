// Vercel.get_domain_contact_verification: Get the registrant contact verification status for a domain. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainContactVerificationInput = {
  /** A valid domain name */
  domain: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDomainContactVerification(input: GetDomainContactVerificationInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_contact_verification", input);
}
