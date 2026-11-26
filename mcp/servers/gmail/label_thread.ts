// Gmail.label_thread: Adds labels to an entire thread in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type LabelThreadInput = {
  /** Required. */
  labelIds: Array<string>;
  /** Required. */
  threadId: string;
};

export function labelThread(input: LabelThreadInput): Promise<unknown> {
  return callMCPTool("Gmail", "label_thread", input);
}
