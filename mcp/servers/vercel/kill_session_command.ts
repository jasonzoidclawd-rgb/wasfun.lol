// Vercel.kill_session_command: Sends a signal to terminate a running command in a session. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type KillSessionCommandInput = {
  /** The unique identifier of the command to terminate. */
  cmdId: string;
  requestBody?: {
    /** The POSIX signal number to send to the process. */
    signal: number;
  };
  /** The unique identifier of the session containing the command. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function killSessionCommand(input: KillSessionCommandInput): Promise<unknown> {
  return callMCPTool("Vercel", "kill_session_command", input);
}
