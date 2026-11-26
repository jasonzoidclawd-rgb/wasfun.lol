// Supabase.list_organizations: Lists all organizations that the user is a member of. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListOrganizationsInput = {

};

export function listOrganizations(input: ListOrganizationsInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_organizations", input);
}
