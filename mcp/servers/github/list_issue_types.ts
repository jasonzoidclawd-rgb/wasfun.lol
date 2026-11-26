// github.list_issue_types: List supported issue types for a repository or its owner organization.
import { callMCPTool } from "../../client.ts";

export type ListIssueTypesInput = {
  /** The account owner of the repository or organization. */
  owner: string;
  /** The name of the repository. */
  repo?: string;
};

export function listIssueTypes(input: ListIssueTypesInput): Promise<unknown> {
  return callMCPTool("github", "list_issue_types", input);
}
