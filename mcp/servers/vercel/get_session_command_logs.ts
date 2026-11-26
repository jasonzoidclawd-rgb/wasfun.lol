// Vercel.get_session_command_logs: Get the stdout, stderr, and error output entries of a command in a session. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetSessionCommandLogsInput = {
  /** The unique identifier of the command to stream logs for. */
  cmdId: string;
  /** The unique identifier of the session containing the command. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getSessionCommandLogs(input: GetSessionCommandLogsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_session_command_logs", input);
}
