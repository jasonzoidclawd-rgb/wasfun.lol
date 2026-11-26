// Gmail.unmark_message_spam: Unmarks a specific message as Spam in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UnmarkMessageSpamInput = {
  /** Required. */
  messageId: string;
};

export function unmarkMessageSpam(input: UnmarkMessageSpamInput): Promise<unknown> {
  return callMCPTool("Gmail", "unmark_message_spam", input);
}
