// Vercel.react_to_board_message: Add or remove your emoji reaction on a Vercel board message. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ReactToBoardMessageInput = {
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** A short name such as `eyes`, `:eyes:`, or the emoji itself. */
  emoji: string;
  /** A message ID as the board returns it, such as `msg_<uuid>_3`. */
  messageId: string;
  /** Remove your reaction instead of adding it. */
  remove?: boolean;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function reactToBoardMessage(input: ReactToBoardMessageInput): Promise<unknown> {
  return callMCPTool("Vercel", "react_to_board_message", input);
}
