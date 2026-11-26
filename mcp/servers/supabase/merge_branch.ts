// Supabase.merge_branch: Merges migrations and edge functions from a development branch to production. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type MergeBranchInput = {
  branch_id: string;
};

export function mergeBranch(input: MergeBranchInput): Promise<unknown> {
  return callMCPTool("Supabase", "merge_branch", input);
}
