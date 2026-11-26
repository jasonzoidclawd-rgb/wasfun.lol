// github.pull_request_review_write: Create and/or submit, delete review of a pull request. [can change data]
import { callMCPTool } from "../../client.ts";

export type PullRequestReviewWriteInput = {
  /** Review comment text */
  body?: string;
  /** SHA of commit to review */
  commitID?: string;
  /** Review action to perform. */
  event?: "APPROVE" | "REQUEST_CHANGES" | "COMMENT";
  /** The write operation to perform on pull request review. */
  method: "create" | "submit_pending" | "delete_pending" | "resolve_thread" | "unresolve_thread";
  /** Repository owner */
  owner: string;
  /** Pull request number */
  pullNumber: number;
  /** Repository name */
  repo: string;
  /** Optional reason for resolving a Copilot code review thread: addressed, wont-fix, or invalid. */
  resolutionReason?: "addressed" | "wont-fix" | "invalid";
  /** The node ID of the review thread (e.g., PRRT_kwDOxxx). */
  threadId?: string;
};

export function pullRequestReviewWrite(input: PullRequestReviewWriteInput): Promise<unknown> {
  return callMCPTool("github", "pull_request_review_write", input);
}
