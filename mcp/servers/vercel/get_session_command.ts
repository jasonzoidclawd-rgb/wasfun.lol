// Vercel.get_session_command: Retrieves the current status and details of a command executed in a session. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetSessionCommandInput = {
  /** The unique identifier of the command to retrieve. */
  cmdId: string;
  /** The unique identifier of the session containing the command. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** If set to "true", the request will block until the command finishes execution. */
  wait?: "true" | "false";
};

export function getSessionCommand(input: GetSessionCommandInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_session_command", input);
}
