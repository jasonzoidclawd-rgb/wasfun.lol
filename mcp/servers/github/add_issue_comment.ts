// github.add_issue_comment: Add a comment and/or reaction to a specific issue or issue comment in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type AddIssueCommentInput = {
  /** Comment content. */
  body?: string;
  /** The numeric ID of the issue or pull request comment to react to. */
  comment_id?: number;
  /** Issue or pull request number to comment on or react to. */
  issue_number: number;
  /** Repository owner */
  owner: string;
  /** Emoji reaction to add. */
  reaction?: "+1" | "-1" | "laugh" | "confused" | "heart" | "hooray" | "rocket" | "eyes";
  /** Repository name */
  repo: string;
};

export function addIssueComment(input: AddIssueCommentInput): Promise<unknown> {
  return callMCPTool("github", "add_issue_comment", input);
}
