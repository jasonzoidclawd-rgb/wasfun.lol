// github.issue_read: Get information about a specific issue in a GitHub repository.
import { callMCPTool } from "../../client.ts";

export type IssueReadInput = {
  /** The number of the issue */
  issue_number: number;
  /** The read operation to perform on a single issue. */
  method: "get" | "get_comments" | "get_sub_issues" | "get_parent" | "get_labels";
  /** The owner of the repository */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** The name of the repository */
  repo: string;
};

export function issueRead(input: IssueReadInput): Promise<unknown> {
  return callMCPTool("github", "issue_read", input);
}
