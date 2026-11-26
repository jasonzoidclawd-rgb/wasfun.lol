// Google_Drive.request_access: Call this tool to request access to a Google Drive file. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RequestAccessInput = {
  /** Optional. */
  emailMessage?: string;
  /** Required. */
  fileId: string;
  /** Required. */
  role: string;
};

export function requestAccess(input: RequestAccessInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "request_access", input);
}
