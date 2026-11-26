// github.update_pull_request_branch: Update the branch of a pull request with the latest changes from the base branch. [can change data]
import { callMCPTool } from "../../client.ts";

export type UpdatePullRequestBranchInput = {
  /** The expected SHA of the pull request's HEAD ref */
  expectedHeadSha?: string;
  /** Repository owner */
  owner: string;
  /** Pull request number */
  pullNumber: number;
  /** Repository name */
  repo: string;
};

export function updatePullRequestBranch(input: UpdatePullRequestBranchInput): Promise<unknown> {
  return callMCPTool("github", "update_pull_request_branch", input);
}
