// Vercel.get_board_thread: Read a Vercel board thread from any message ID in it: the root message and its latest replies, oldest first. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetBoardThreadInput = {
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** How many of the latest replies to return, 50 by default. */
  latest?: number;
  /** A message ID as the board returns it, such as `msg_<uuid>_3`. */
  messageId: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function getBoardThread(input: GetBoardThreadInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_board_thread", input);
}
