// Vercel.get_records: Retrieves a list of DNS records created for a domain name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRecordsInput = {
  domain: string;
  /** Maximum number of records to list from a request. */
  limit?: string;
  /** Get records created after this JavaScript timestamp. */
  since?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get records created before this JavaScript timestamp. */
  until?: string;
};

export function getRecords(input: GetRecordsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_records", input);
}
