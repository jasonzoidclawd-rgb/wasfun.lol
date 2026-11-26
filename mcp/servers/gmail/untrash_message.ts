// Gmail.untrash_message: Removes a specific message from the Trash in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UntrashMessageInput = {
  /** Required. */
  messageId: string;
};

export function untrashMessage(input: UntrashMessageInput): Promise<unknown> {
  return callMCPTool("Gmail", "untrash_message", input);
}
