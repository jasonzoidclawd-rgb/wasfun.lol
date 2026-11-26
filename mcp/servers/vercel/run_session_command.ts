// Vercel.run_session_command: Run a command (an executable plus args) inside a running sandbox session, with optional cwd, environment variables, sudo, and timeout. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RunSessionCommandInput = {
  requestBody?: {
    /** Arguments to pass to the command. */
    args?: Array<string>;
    /** The executable or shell command to run. */
    command: string;
    /** The working directory in which to execute the command. */
    cwd?: string;
    /** Additional environment variables to set for this command. */
    env?: Record<string, string>;
    /** If true, stream the logs of the command execution in real-time via ND-JSON. */
    logs?: boolean;
    /** Execute the command with root (superuser) privileges. */
    sudo?: boolean;
    /** Maximum duration in milliseconds the command may run before it is killed with SIGKILL, up to 5 hours. */
    timeout?: number;
    /** If true, returns an ND-JSON stream that emits the command status when started and again when finished. */
    wait?: boolean;
  };
  /** The unique identifier of the session in which to execute the command. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function runSessionCommand(input: RunSessionCommandInput): Promise<unknown> {
  return callMCPTool("Vercel", "run_session_command", input);
}
