// github.list_tags: List git tags in a GitHub repository
import { callMCPTool } from "../../client.ts";

export type ListTagsInput = {
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
};

export function listTags(input: ListTagsInput): Promise<unknown> {
  return callMCPTool("github", "list_tags", input);
}
