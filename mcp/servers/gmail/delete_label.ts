// Gmail.delete_label: Deletes a label in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteLabelInput = {
  /** Required. */
  labelId: string;
};

export function deleteLabel(input: DeleteLabelInput): Promise<unknown> {
  return callMCPTool("Gmail", "delete_label", input);
}
