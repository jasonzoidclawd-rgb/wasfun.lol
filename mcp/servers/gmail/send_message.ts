// Gmail.send_message: FILE REFERENCES: to attach a file you can read here, don't type its base64; set the attachment's content to a file reference, sha256:<64 lowercase hex>:<its ... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SendMessageInput = {
  /** Optional. */
  attachments?: Array<unknown>;
  /** Optional. */
  bcc?: Array<string>;
  /** Optional. */
  body?: string;
  /** Optional. */
  cc?: Array<string>;
  /** Optional. */
  draftId?: string;
  /** Optional. */
  htmlBody?: string;
  /** Optional. */
  includeSignature?: boolean;
  /** Optional. */
  replyThreadId?: string;
  /** Optional. */
  replyToMessageId?: string;
  /** Optional. */
  subject?: string;
  /** Optional. */
  to?: Array<string>;
};

export function sendMessage(input: SendMessageInput): Promise<unknown> {
  return callMCPTool("Gmail", "send_message", input);
}
