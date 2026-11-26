// Vercel.reply_to_board_thread: Reply in a Vercel board thread as the authenticated user. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ReplyToBoardThreadInput = {
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** A random key you choose for this post. */
  idempotencyKey?: string;
  /** The ID of the thread's newest message as you read it (`newestId`, or the root's ID when it has no replies). */
  ifLatestMessageId?: string;
  /** A message ID as the board returns it, such as `msg_<uuid>_3`. */
  messageId: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Markdown text, as the authenticated user. */
  text: string;
};

export function replyToBoardThread(input: ReplyToBoardThreadInput): Promise<unknown> {
  return callMCPTool("Vercel", "reply_to_board_thread", input);
}
