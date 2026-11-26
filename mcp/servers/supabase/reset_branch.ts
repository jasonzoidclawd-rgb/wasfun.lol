// Supabase.reset_branch: Resets migrations of a development branch. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ResetBranchInput = {
  branch_id: string;
  /** Reset your development branch to a specific migration version. */
  migration_version?: string;
};

export function resetBranch(input: ResetBranchInput): Promise<unknown> {
  return callMCPTool("Supabase", "reset_branch", input);
}
