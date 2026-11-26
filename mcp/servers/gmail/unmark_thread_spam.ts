// Gmail.unmark_thread_spam: Unmarks an entire thread as Spam in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UnmarkThreadSpamInput = {
  /** Required. */
  threadId: string;
};

export function unmarkThreadSpam(input: UnmarkThreadSpamInput): Promise<unknown> {
  return callMCPTool("Gmail", "unmark_thread_spam", input);
}
