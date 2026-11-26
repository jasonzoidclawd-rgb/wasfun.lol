// Vercel.reply_to_toolbar_thread: Post a reply, as the authenticated user, to an existing Vercel Toolbar comment thread. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ReplyToToolbarThreadInput = {
  /** The message content in markdown format */
  markdown: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** ID of the toolbar thread to reply to, from the id of a thread returned by list_toolbar_threads or get_toolbar_thread. */
  threadId: string;
};

export function replyToToolbarThread(input: ReplyToToolbarThreadInput): Promise<unknown> {
  return callMCPTool("Vercel", "reply_to_toolbar_thread", input);
}
