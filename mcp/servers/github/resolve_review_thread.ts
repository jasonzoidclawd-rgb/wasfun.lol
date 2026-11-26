// github.resolve_review_thread: Mark a pull request review thread as resolved. [can change data]
import { callMCPTool } from "../../client.ts";

export type ResolveReviewThreadInput = {
  /** The repository owner (user or organization name). */
  owner: string;
  /** The repository name. */
  repo: string;
  /** The GraphQL node ID of the review thread to resolve */
  threadId: string;
};

export function resolveReviewThread(input: ResolveReviewThreadInput): Promise<unknown> {
  return callMCPTool("github", "resolve_review_thread", input);
}
