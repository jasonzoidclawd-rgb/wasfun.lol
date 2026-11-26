// Vercel.edit_toolbar_message: Overwrite the markdown content of an existing message in a toolbar thread. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type EditToolbarMessageInput = {
  /** The updated message content in markdown format */
  markdown: string;
  /** ID of the message to edit, from the messages returned by get_toolbar_thread or reply_to_toolbar_thread. */
  messageId: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** ID of the toolbar thread containing the message, from the id of a thread returned by list_toolbar_threads or get_toolbar_thread. */
  threadId: string;
};

export function editToolbarMessage(input: EditToolbarMessageInput): Promise<unknown> {
  return callMCPTool("Vercel", "edit_toolbar_message", input);
}
