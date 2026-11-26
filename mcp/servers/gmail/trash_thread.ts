// Gmail.trash_thread: Moves an entire thread to the Trash (soft delete) in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type TrashThreadInput = {
  /** Required. */
  threadId: string;
};

export function trashThread(input: TrashThreadInput): Promise<unknown> {
  return callMCPTool("Gmail", "trash_thread", input);
}
