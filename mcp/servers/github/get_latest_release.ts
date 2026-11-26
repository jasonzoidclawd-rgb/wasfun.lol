// github.get_latest_release: Get the latest release in a GitHub repository
import { callMCPTool } from "../../client.ts";

export type GetLatestReleaseInput = {
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
};

export function getLatestRelease(input: GetLatestReleaseInput): Promise<unknown> {
  return callMCPTool("github", "get_latest_release", input);
}
