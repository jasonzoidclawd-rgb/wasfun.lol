// github.create_pull_request: Create a new pull request in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type CreatePullRequestInput = {
  /** Branch to merge into */
  base: string;
  /** PR description */
  body?: string;
  /** Create as draft PR */
  draft?: boolean;
  /** Branch containing changes */
  head: string;
  /** Allow maintainer edits */
  maintainer_can_modify?: boolean;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
  /** GitHub usernames or ORG/team-slug team reviewers to request reviews from */
  reviewers?: Array<string>;
  /** PR title */
  title: string;
};

export function createPullRequest(input: CreatePullRequestInput): Promise<unknown> {
  return callMCPTool("github", "create_pull_request", input);
}
