// github.add_reply_to_pull_request_comment: Add a reply and/or reaction to an existing pull request comment. [can change data]
import { callMCPTool } from "../../client.ts";

export type AddReplyToPullRequestCommentInput = {
  /** The text of the reply. */
  body?: string;
  /** The numeric ID of the pull request review comment to reply or react to. */
  commentId: number;
  /** Repository owner */
  owner: string;
  /** Pull request number. */
  pullNumber?: number;
  /** Emoji reaction to add. */
  reaction?: "+1" | "-1" | "laugh" | "confused" | "heart" | "hooray" | "rocket" | "eyes";
  /** Repository name */
  repo: string;
};

export function addReplyToPullRequestComment(input: AddReplyToPullRequestCommentInput): Promise<unknown> {
  return callMCPTool("github", "add_reply_to_pull_request_comment", input);
}
