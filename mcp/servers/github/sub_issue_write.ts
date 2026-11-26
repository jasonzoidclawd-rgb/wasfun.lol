// github.sub_issue_write: Add a sub-issue to a parent issue in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type SubIssueWriteInput = {
  /** The ID of the sub-issue to be prioritized after (either after_id OR before_id should be specified) */
  after_id?: number;
  /** The ID of the sub-issue to be prioritized before (either after_id OR before_id should be specified) */
  before_id?: number;
  /** The number of the parent issue */
  issue_number: number;
  /** The action to perform on a single sub-issue Options are: - 'add' - add a sub-issue to a parent issue in a GitHub repository. */
  method: "add" | "remove" | "reprioritize";
  /** Repository owner */
  owner: string;
  /** When true, replaces the sub-issue's current parent issue. */
  replace_parent?: boolean;
  /** Repository name */
  repo: string;
  /** The ID of the sub-issue to add. */
  sub_issue_id: number;
};

export function subIssueWrite(input: SubIssueWriteInput): Promise<unknown> {
  return callMCPTool("github", "sub_issue_write", input);
}
