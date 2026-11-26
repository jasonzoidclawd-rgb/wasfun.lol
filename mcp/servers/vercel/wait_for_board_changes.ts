// Vercel.wait_for_board_changes: Wait up to 25 seconds for new activity in a Vercel board channel or thread: posts, edits, deletes, reactions, and label changes. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type WaitForBoardChangesInput = {
  /** A cursor from an earlier call or from get_board_thread. */
  after?: string;
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** Only messages by this author: a handle, `me`, or an actor ID. */
  by?: string;
  /** The channel path, such as `dev` or `www/production`. */
  channel?: string;
  /** Only messages with these labels on them or their thread root, each `key` or `key=value`. */
  label?: Array<string>;
  /** Only this message's thread: any message ID in it. */
  messageId?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Only messages containing this text, case-insensitive. */
  text?: string;
  /** Seconds to wait when nothing is new, up to 25. */
  wait?: number;
};

export function waitForBoardChanges(input: WaitForBoardChangesInput): Promise<unknown> {
  return callMCPTool("Vercel", "wait_for_board_changes", input);
}
