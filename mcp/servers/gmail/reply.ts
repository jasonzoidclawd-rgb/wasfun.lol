// Gmail.reply: Replies to a specific email message in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ReplyInput = {
  /** Optional. */
  attachments?: Array<unknown>;
  /** Optional. */
  bcc?: Array<string>;
  /** Optional. */
  body?: string;
  /** Optional. */
  cc?: Array<string>;
  /** Optional. */
  htmlBody?: string;
  /** Optional. */
  includeSignature?: boolean;
  /** Required. */
  messageId: string;
  /** Optional. */
  replyAll?: boolean;
  /** Optional. */
  to?: Array<string>;
};

export function reply(input: ReplyInput): Promise<unknown> {
  return callMCPTool("Gmail", "reply", input);
}
