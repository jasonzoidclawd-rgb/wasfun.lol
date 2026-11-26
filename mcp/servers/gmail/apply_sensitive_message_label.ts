// Gmail.apply_sensitive_message_label: Prefer `trash_message` or `mark_message_spam` instead. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ApplySensitiveMessageLabelInput = {
  /** Required. */
  labelOption: "LABEL_OPTION_UNSPECIFIED" | "TRASH" | "SPAM";
  /** Required. */
  messageId: string;
};

export function applySensitiveMessageLabel(input: ApplySensitiveMessageLabelInput): Promise<unknown> {
  return callMCPTool("Gmail", "apply_sensitive_message_label", input);
}
