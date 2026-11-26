// github.list_releases: List releases in a GitHub repository
import { callMCPTool } from "../../client.ts";

export type ListReleasesInput = {
  /** Subset of fields to return for each release. */
  fields?: Array<"id" | "tag_name" | "name" | "body" | "html_url" | "published_at" | "prerelease" | "draft" | "author">;
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
};

export function listReleases(input: ListReleasesInput): Promise<unknown> {
  return callMCPTool("github", "list_releases", input);
}
