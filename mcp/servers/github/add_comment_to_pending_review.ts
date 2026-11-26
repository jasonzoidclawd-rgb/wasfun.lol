// github.add_comment_to_pending_review: Add review comment to the requester's latest pending pull request review. [can change data]
import { callMCPTool } from "../../client.ts";

export type AddCommentToPendingReviewInput = {
  /** The text of the review comment */
  body: string;
  /** The line of the blob in the pull request diff that the comment applies to. */
  line?: number;
  /** Repository owner */
  owner: string;
  /** The relative path to the file that necessitates a comment */
  path: string;
  /** Pull request number */
  pullNumber: number;
  /** Repository name */
  repo: string;
  /** The side of the diff to comment on. */
  side?: "LEFT" | "RIGHT";
  /** For multi-line comments, the first line of the range that the comment applies to */
  startLine?: number;
  /** For multi-line comments, the starting side of the diff that the comment applies to. */
  startSide?: "LEFT" | "RIGHT";
  /** The level at which the comment is targeted */
  subjectType: "FILE" | "LINE";
};

export function addCommentToPendingReview(input: AddCommentToPendingReviewInput): Promise<unknown> {
  return callMCPTool("github", "add_comment_to_pending_review", input);
}
