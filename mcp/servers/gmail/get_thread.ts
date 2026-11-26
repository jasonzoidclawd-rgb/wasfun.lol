// Gmail.get_thread: ATTACHMENTS: this tool gives an attachment's name, not its contents, so if the person needs what it says or the file itself, call Anthropic's download_gmail_...
import { callMCPTool } from "../../client.ts";

export type GetThreadInput = {
  /** Optional. */
  messageFormat?: "MESSAGE_FORMAT_UNSPECIFIED" | "MINIMAL" | "FULL_CONTENT" | "METADATA_ONLY" | "PLAIN_TEXT";
  /** Required. */
  threadId: string;
};

export function getThread(input: GetThreadInput): Promise<unknown> {
  return callMCPTool("Gmail", "get_thread", input);
}
