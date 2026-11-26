// github.unresolve_review_thread: Mark a previously resolved pull request review thread as unresolved. [can change data]
import { callMCPTool } from "../../client.ts";

export type UnresolveReviewThreadInput = {
  /** The repository owner (user or organization name). */
  owner: string;
  /** The repository name. */
  repo: string;
  /** The GraphQL node ID of the review thread to unresolve */
  threadId: string;
};

export function unresolveReviewThread(input: UnresolveReviewThreadInput): Promise<unknown> {
  return callMCPTool("github", "unresolve_review_thread", input);
}
