// Gmail.untrash_thread: Removes an entire thread from the Trash in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UntrashThreadInput = {
  /** Required. */
  threadId: string;
};

export function untrashThread(input: UntrashThreadInput): Promise<unknown> {
  return callMCPTool("Gmail", "untrash_thread", input);
}
