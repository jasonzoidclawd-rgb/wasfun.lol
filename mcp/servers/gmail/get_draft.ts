// Gmail.get_draft: Retrieves a specific draft email from the authenticated user's Gmail account by ID, including its `viewUrl` for viewing and editing in the Gmail Web UI.
import { callMCPTool } from "../../client.ts";

export type GetDraftInput = {
  /** Required. */
  draftId: string;
  /** Optional. */
  messageFormat?: "MESSAGE_FORMAT_UNSPECIFIED" | "MINIMAL" | "FULL_CONTENT" | "METADATA_ONLY" | "PLAIN_TEXT" | "RAW";
};

export function getDraft(input: GetDraftInput): Promise<unknown> {
  return callMCPTool("Gmail", "get_draft", input);
}
