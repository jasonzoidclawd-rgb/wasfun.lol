// Gmail.delete_draft: Deletes a draft email in the authenticated user's Gmail account using its draft ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteDraftInput = {
  /** Required. */
  draftId: string;
};

export function deleteDraft(input: DeleteDraftInput): Promise<unknown> {
  return callMCPTool("Gmail", "delete_draft", input);
}
