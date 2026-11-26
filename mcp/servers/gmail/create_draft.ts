// Gmail.create_draft: FILE REFERENCES: to attach a file you can read here, don't type its base64; set the attachment's content to a file reference, sha256:<64 lowercase hex>:<its ... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateDraftInput = {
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
  /** Optional. */
  replyToMessageId?: string;
  /** Optional. */
  subject?: string;
  /** Optional. */
  to?: Array<string>;
};

export function createDraft(input: CreateDraftInput): Promise<unknown> {
  return callMCPTool("Gmail", "create_draft", input);
}
