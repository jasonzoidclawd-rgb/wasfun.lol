// Vercel.list_session_commands: Retrieves a list of all commands that have been executed in a session, including their current status, exit codes, and execution times, ordered from the most... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListSessionCommandsInput = {
  /** The unique identifier of the session to list commands for. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listSessionCommands(input: ListSessionCommandsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_session_commands", input);
}
