// github.pull_request_read: Get information on a specific pull request in GitHub repository.
import { callMCPTool } from "../../client.ts";

export type PullRequestReadInput = {
  /** Cursor for pagination, used only by the get_review_comments method. */
  after?: string;
  /** Action to specify what pull request data needs to be retrieved from GitHub. */
  method: "get" | "get_diff" | "get_status" | "get_files" | "get_commits" | "get_review_comments" | "get_reviews" | "get_comments" | "get_check_runs";
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Pull request number */
  pullNumber: number;
  /** Repository name */
  repo: string;
};

export function pullRequestRead(input: PullRequestReadInput): Promise<unknown> {
  return callMCPTool("github", "pull_request_read", input);
}
