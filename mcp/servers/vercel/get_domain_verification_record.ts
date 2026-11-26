// Vercel.get_domain_verification_record: Get the TXT verification record needed to claim ownership of a domain for the authenticated team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainVerificationRecordInput = {
  /** The domain name to get the verification record for */
  domain: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDomainVerificationRecord(input: GetDomainVerificationRecordInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_verification_record", input);
}
