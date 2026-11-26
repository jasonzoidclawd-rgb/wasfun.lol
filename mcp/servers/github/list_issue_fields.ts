// github.list_issue_fields: List issue fields for a repository or organization.
import { callMCPTool } from "../../client.ts";

export type ListIssueFieldsInput = {
  /** The account owner of the repository or organization. */
  owner: string;
  /** The name of the repository. */
  repo?: string;
};

export function listIssueFields(input: ListIssueFieldsInput): Promise<unknown> {
  return callMCPTool("github", "list_issue_fields", input);
}
