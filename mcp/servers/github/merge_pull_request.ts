// github.merge_pull_request: Merge a pull request in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type MergePullRequestInput = {
  /** Extra detail for merge commit */
  commit_message?: string;
  /** Title for merge commit */
  commit_title?: string;
  /** The expected SHA of the pull request's HEAD ref */
  expectedHeadSha?: string;
  /** Merge method */
  merge_method?: "merge" | "squash" | "rebase";
  /** Repository owner */
  owner: string;
  /** Pull request number */
  pullNumber: number;
  /** Repository name */
  repo: string;
};

export function mergePullRequest(input: MergePullRequestInput): Promise<unknown> {
  return callMCPTool("github", "merge_pull_request", input);
}
