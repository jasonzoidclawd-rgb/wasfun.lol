// Supabase.rebase_branch: Rebases a development branch on production. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RebaseBranchInput = {
  branch_id: string;
};

export function rebaseBranch(input: RebaseBranchInput): Promise<unknown> {
  return callMCPTool("Supabase", "rebase_branch", input);
}
