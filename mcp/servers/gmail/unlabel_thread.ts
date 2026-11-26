// Gmail.unlabel_thread: Removes labels from an entire thread in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UnlabelThreadInput = {
  /** Required. */
  labelIds: Array<string>;
  /** Required. */
  threadId: string;
};

export function unlabelThread(input: UnlabelThreadInput): Promise<unknown> {
  return callMCPTool("Gmail", "unlabel_thread", input);
}
