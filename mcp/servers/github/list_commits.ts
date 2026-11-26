// github.list_commits: Get list of commits of a branch in a GitHub repository.
import { callMCPTool } from "../../client.ts";

export type ListCommitsInput = {
  /** Author username or email address to filter commits by */
  author?: string;
  /** Subset of fields to return for each commit. */
  fields?: Array<"sha" | "html_url" | "commit" | "author" | "committer">;
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Only commits containing this file path will be returned */
  path?: string;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
  /** Commit SHA, branch or tag name to list commits of. */
  sha?: string;
  /** Only commits after this date will be returned (ISO 8601 format: YYYY-MM-DDTHH:MM:SSZ or YYYY-MM-DD) */
  since?: string;
  /** Only commits before this date will be returned (ISO 8601 format: YYYY-MM-DDTHH:MM:SSZ or YYYY-MM-DD) */
  until?: string;
};

export function listCommits(input: ListCommitsInput): Promise<unknown> {
  return callMCPTool("github", "list_commits", input);
}
