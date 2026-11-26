// github.list_branches: List branches in a GitHub repository
import { callMCPTool } from "../../client.ts";

export type ListBranchesInput = {
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
};

export function listBranches(input: ListBranchesInput): Promise<unknown> {
  return callMCPTool("github", "list_branches", input);
}
