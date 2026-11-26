// Gmail.get_message: ATTACHMENTS: this tool gives an attachment's name, not its contents, so if the person needs what it says or the file itself, call Anthropic's download_gmail_...
import { callMCPTool } from "../../client.ts";

export type GetMessageInput = {
  /** Optional. */
  messageFormat?: "MESSAGE_FORMAT_UNSPECIFIED" | "MINIMAL" | "FULL_CONTENT" | "METADATA_ONLY" | "PLAIN_TEXT" | "RAW";
  /** Required. */
  messageId: string;
};

export function getMessage(input: GetMessageInput): Promise<unknown> {
  return callMCPTool("Gmail", "get_message", input);
}
