// github.issue_write: Create a new or update an existing issue in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type IssueWriteInput = {
  /** Usernames to assign to this issue */
  assignees?: Array<string>;
  /** Issue body content */
  body?: string;
  /** Issue number that this issue is a duplicate of. */
  duplicate_of?: number;
  /** Issue field values to set or clear. */
  issue_fields?: Array<{
      /** Set to true to clear this field's current value on the issue. */
      delete?: boolean;
      /** Issue field name (case-insensitive). */
      field_name: string;
      /** Option name for single-select fields. */
      field_option_name?: string;
      /** Value to set. */
      value?: string | number | boolean;
    }>;
  /** Issue number to update */
  issue_number?: number;
  /** Labels to apply to this issue */
  labels?: Array<string>;
  /** Write operation to perform on a single issue. */
  method: "create" | "update";
  /** Milestone number */
  milestone?: number;
  /** Repository owner */
  owner: string;
  /** Issue number of the parent issue. */
  parent_issue_number?: number;
  /** Repository owner of the parent issue. */
  parent_owner?: string;
  /** Repository name of the parent issue. */
  parent_repo?: string;
  /** Repository name */
  repo: string;
  /** New state */
  state?: "open" | "closed";
  /** Reason for the state change. */
  state_reason?: "completed" | "not_planned" | "duplicate";
  /** Issue title */
  title?: string;
  /** Type of this issue. */
  type?: string | null;
};

export function issueWrite(input: IssueWriteInput): Promise<unknown> {
  return callMCPTool("github", "issue_write", input);
}
