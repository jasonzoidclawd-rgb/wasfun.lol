// Gmail.update_message_labels: Atomically adds and/or removes labels from a specific message in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateMessageLabelsInput = {
  /** Optional. */
  addLabelIds?: Array<string>;
  /** Required. */
  messageId: string;
  /** Optional. */
  removeLabelIds?: Array<string>;
};

export function updateMessageLabels(input: UpdateMessageLabelsInput): Promise<unknown> {
  return callMCPTool("Gmail", "update_message_labels", input);
}
