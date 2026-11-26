// github.update_issue_comment: Update the body of an existing issue or pull request conversation comment. [can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateIssueCommentInput = {
  /** New comment content */
  body: string;
  /** The numeric ID of the issue or pull request conversation comment to update. */
  comment_id: number;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
};

export function updateIssueComment(input: UpdateIssueCommentInput): Promise<unknown> {
  return callMCPTool("github", "update_issue_comment", input);
}
