// github.get_label: Get a specific label from a repository.
import { callMCPTool } from "../../client.ts";

export type GetLabelInput = {
  /** Label name. */
  name: string;
  /** Repository owner (username or organization name) */
  owner: string;
  /** Repository name */
  repo: string;
};

export function getLabel(input: GetLabelInput): Promise<unknown> {
  return callMCPTool("github", "get_label", input);
}
