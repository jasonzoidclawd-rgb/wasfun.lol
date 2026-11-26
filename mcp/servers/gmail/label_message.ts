// Gmail.label_message: Adds one or more labels to a specific message in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type LabelMessageInput = {
  /** Required. */
  labelIds: Array<string>;
  /** Required. */
  messageId: string;
};

export function labelMessage(input: LabelMessageInput): Promise<unknown> {
  return callMCPTool("Gmail", "label_message", input);
}
