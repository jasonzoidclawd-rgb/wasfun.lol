// Supabase.get_organization: Gets details for an organization. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetOrganizationInput = {
  /** The organization ID */
  id: string;
};

export function getOrganization(input: GetOrganizationInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_organization", input);
}
