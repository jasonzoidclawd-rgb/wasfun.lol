// Supabase.create_branch: Creates a development branch on a Supabase project, which can incur hourly compute and other usage charges. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateBranchInput = {
  /** Name of the branch to create */
  name: string;
  project_id: string;
};

export function createBranch(input: CreateBranchInput): Promise<unknown> {
  return callMCPTool("Supabase", "create_branch", input);
}
