// github.update_pull_request: Update an existing pull request in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type UpdatePullRequestInput = {
  /** New base branch name */
  base?: string;
  /** New description */
  body?: string;
  /** Mark pull request as draft (true) or ready for review (false) */
  draft?: boolean;
  /** Allow maintainer edits */
  maintainer_can_modify?: boolean;
  /** Repository owner */
  owner: string;
  /** Pull request number to update */
  pullNumber: number;
  /** Repository name */
  repo: string;
  /** GitHub usernames or ORG/team-slug team reviewers to request reviews from */
  reviewers?: Array<string>;
  /** New state */
  state?: "open" | "closed";
  /** New title */
  title?: string;
};

export function updatePullRequest(input: UpdatePullRequestInput): Promise<unknown> {
  return callMCPTool("github", "update_pull_request", input);
}
