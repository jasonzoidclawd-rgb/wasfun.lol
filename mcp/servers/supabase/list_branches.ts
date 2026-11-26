// Supabase.list_branches: Lists all development branches of a Supabase project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListBranchesInput = {
  project_id: string;
};

export function listBranches(input: ListBranchesInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_branches", input);
}
