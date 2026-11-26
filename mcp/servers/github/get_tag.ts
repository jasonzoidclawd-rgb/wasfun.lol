// github.get_tag: Get details about a specific git tag in a GitHub repository
import { callMCPTool } from "../../client.ts";

export type GetTagInput = {
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
  /** Tag name */
  tag: string;
};

export function getTag(input: GetTagInput): Promise<unknown> {
  return callMCPTool("github", "get_tag", input);
}
