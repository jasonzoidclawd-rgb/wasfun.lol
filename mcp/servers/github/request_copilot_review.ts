// github.request_copilot_review: Request a GitHub Copilot code review for a pull request. [can change data]
import { callMCPTool } from "../../client.ts";

export type RequestCopilotReviewInput = {
  /** Repository owner */
  owner: string;
  /** Pull request number */
  pullNumber: number;
  /** Repository name */
  repo: string;
};

export function requestCopilotReview(input: RequestCopilotReviewInput): Promise<unknown> {
  return callMCPTool("github", "request_copilot_review", input);
}
