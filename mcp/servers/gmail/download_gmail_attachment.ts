// Gmail.download_gmail_attachment: Gets the file of an email attachment, such as a PDF, to read or save it.
import { callMCPTool } from "../../client.ts";

export type DownloadGmailAttachmentInput = {
  /** The attachment's ID, as get_message or get_thread listed it. */
  attachmentId?: string;
  /** The attachment's number in this tool's own list of the email's attachments. */
  attachmentIndex?: number;
  /** The attachment's file name, as get_message or get_thread listed it. */
  filename?: string;
  /** The email's ID, as search_threads, get_thread or get_message gave it. */
  messageId: string;
  /** The attachment's MIME type, as get_message or get_thread listed it. */
  mimeType?: string;
};

export function downloadGmailAttachment(input: DownloadGmailAttachmentInput): Promise<unknown> {
  return callMCPTool("Gmail", "download_gmail_attachment", input);
}
