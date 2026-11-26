// Vercel.get_contact_info_schema: Retrieve the contact-field schema required by a domain's TLD. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetContactInfoSchemaInput = {
  /** A valid domain name */
  domain: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getContactInfoSchema(input: GetContactInfoSchemaInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_contact_info_schema", input);
}
