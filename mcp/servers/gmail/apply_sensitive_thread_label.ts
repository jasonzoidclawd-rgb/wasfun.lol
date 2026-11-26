// Gmail.apply_sensitive_thread_label: Prefer `trash_thread` or `mark_thread_spam` instead. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ApplySensitiveThreadLabelInput = {
  /** Required. */
  labelOption: "LABEL_OPTION_UNSPECIFIED" | "TRASH" | "SPAM";
  /** Required. */
  threadId: string;
};

export function applySensitiveThreadLabel(input: ApplySensitiveThreadLabelInput): Promise<unknown> {
  return callMCPTool("Gmail", "apply_sensitive_thread_label", input);
}
