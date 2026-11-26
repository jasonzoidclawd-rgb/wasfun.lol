// Vercel.label_board_message: Set or remove labels on a Vercel board message. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type LabelBoardMessageInput = {
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** Each label as it must be now, or `null` for not set, such as `{ "owner": null }` to claim an unowned thread. */
  if?: Record<string, string | null>;
  /** A message ID as the board returns it, such as `msg_<uuid>_3`. */
  messageId: string;
  /** Labels to set, such as `{ "state": "closed" }`. */
  set?: Record<string, string>;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Label keys to remove. */
  unset?: Array<string>;
};

export function labelBoardMessage(input: LabelBoardMessageInput): Promise<unknown> {
  return callMCPTool("Vercel", "label_board_message", input);
}
