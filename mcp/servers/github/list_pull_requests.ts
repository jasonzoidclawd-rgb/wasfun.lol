// github.list_pull_requests: List pull requests in a GitHub repository.
import { callMCPTool } from "../../client.ts";

export type ListPullRequestsInput = {
  /** Filter by base branch */
  base?: string;
  /** Sort direction */
  direction?: "asc" | "desc";
  /** Subset of fields to return for each pull request. */
  fields?: Array<"number" | "title" | "body" | "state" | "draft" | "merged" | "mergeable_state" | "html_url" | "user" | "labels" | "assignees" | "requested_reviewers" | "merged_by" | "head" | "base" | "additions" | "deletions" | "changed_files" | "commits" | "comments" | "created_at" | "updated_at" | "closed_at" | "merged_at" | "milestone">;
  /** Filter by head user/org and branch */
  head?: string;
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
  /** Sort by */
  sort?: "created" | "updated" | "popularity" | "long-running";
  /** Filter by state */
  state?: "open" | "closed" | "all";
};

export function listPullRequests(input: ListPullRequestsInput): Promise<unknown> {
  return callMCPTool("github", "list_pull_requests", input);
}
