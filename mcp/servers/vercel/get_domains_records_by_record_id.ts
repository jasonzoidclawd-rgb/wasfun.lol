// Vercel.get_domains_records_by_record_id: Retrieve a single DNS record by its record ID for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainsRecordsByRecordIdInput = {
  /** The unique ID of the DNS record */
  recordId: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDomainsRecordsByRecordId(input: GetDomainsRecordsByRecordIdInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domains_records_by_record_id", input);
}
