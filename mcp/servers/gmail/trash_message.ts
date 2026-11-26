// Gmail.trash_message: Moves a specific message to the Trash (soft delete) in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type TrashMessageInput = {
  /** Required. */
  messageId: string;
};

export function trashMessage(input: TrashMessageInput): Promise<unknown> {
  return callMCPTool("Gmail", "trash_message", input);
}
