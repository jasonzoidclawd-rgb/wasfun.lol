// Gmail.update_draft: Updates an existing draft email in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateDraftInput = {
  /** Optional. */
  attachments?: Array<unknown>;
  /** Optional. */
  bcc?: Array<string>;
  /** Optional. */
  body?: string;
  /** Optional. */
  cc?: Array<string>;
  /** Required. */
  draftId: string;
  /** Optional. */
  htmlBody?: string;
  /** Optional. */
  subject?: string;
  /** Optional. */
  to?: Array<string>;
};

export function updateDraft(input: UpdateDraftInput): Promise<unknown> {
  return callMCPTool("Gmail", "update_draft", input);
}
