// Vercel.update_record: Update an existing DNS record by record ID: name, value, type, TTL, MX priority, SRV or HTTPS data, or comment. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateRecordInput = unknown;

export function updateRecord(input: UpdateRecordInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_record", input);
}
