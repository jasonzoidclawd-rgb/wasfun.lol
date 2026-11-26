// Gmail.mark_message_spam: Marks a specific message as Spam in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type MarkMessageSpamInput = {
  /** Required. */
  messageId: string;
};

export function markMessageSpam(input: MarkMessageSpamInput): Promise<unknown> {
  return callMCPTool("Gmail", "mark_message_spam", input);
}
