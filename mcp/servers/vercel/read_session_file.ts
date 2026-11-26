// Vercel.read_session_file: Read a file from a session's filesystem by path (absolute, or relative to an optional cwd). [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ReadSessionFileInput = {
  requestBody: {
    /** The base directory for resolving relative paths. */
    cwd?: string;
    /** The path of the file to read. */
    path: string;
  };
  /** The unique identifier of the session to read the file from. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function readSessionFile(input: ReadSessionFileInput): Promise<unknown> {
  return callMCPTool("Vercel", "read_session_file", input);
}
