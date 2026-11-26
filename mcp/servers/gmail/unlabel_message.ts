// Gmail.unlabel_message: Removes one or more labels from a specific message in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UnlabelMessageInput = {
  /** Required. */
  labelIds: Array<string>;
  /** Required. */
  messageId: string;
};

export function unlabelMessage(input: UnlabelMessageInput): Promise<unknown> {
  return callMCPTool("Gmail", "unlabel_message", input);
}
