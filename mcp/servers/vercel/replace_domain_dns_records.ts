// Vercel.replace_domain_dns_records: Replace the DNS records for a domain using a BIND zone file supplied in requestBody. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ReplaceDomainDnsRecordsInput = {
  /** The domain name */
  domain: string;
  /** DNS records in BIND zone-file format. */
  requestBody: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function replaceDomainDnsRecords(input: ReplaceDomainDnsRecordsInput): Promise<unknown> {
  return callMCPTool("Vercel", "replace_domain_dns_records", input);
}
