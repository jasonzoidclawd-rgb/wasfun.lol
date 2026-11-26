// github.get_release_by_tag: Get a specific release by its tag name in a GitHub repository
import { callMCPTool } from "../../client.ts";

export type GetReleaseByTagInput = {
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
  /** Tag name (e.g., 'v1.0.0') */
  tag: string;
};

export function getReleaseByTag(input: GetReleaseByTagInput): Promise<unknown> {
  return callMCPTool("github", "get_release_by_tag", input);
}
