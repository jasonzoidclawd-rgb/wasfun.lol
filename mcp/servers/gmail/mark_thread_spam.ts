// Gmail.mark_thread_spam: Marks an entire thread as Spam in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type MarkThreadSpamInput = {
  /** Required. */
  threadId: string;
};

export function markThreadSpam(input: MarkThreadSpamInput): Promise<unknown> {
  return callMCPTool("Gmail", "mark_thread_spam", input);
}
