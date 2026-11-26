// github.create_branch: Create a new branch in a GitHub repository [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateBranchInput = {
  /** Name for new branch */
  branch: string;
  /** Source branch (defaults to repo default) */
  from_branch?: string;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
};

export function createBranch(input: CreateBranchInput): Promise<unknown> {
  return callMCPTool("github", "create_branch", input);
}
