// Supabase.delete_branch: Deletes a development branch. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteBranchInput = {
  branch_id: string;
};

export function deleteBranch(input: DeleteBranchInput): Promise<unknown> {
  return callMCPTool("Supabase", "delete_branch", input);
}
