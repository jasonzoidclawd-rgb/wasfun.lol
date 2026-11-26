// Vercel.create_session_directory: Creates a new directory in a session's filesystem. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateSessionDirectoryInput = {
  requestBody?: {
    /** The base directory for resolving relative paths. */
    cwd?: string;
    /** The path of the directory to create. */
    path: string;
    /** If true, creates parent directories as needed (like `mkdir -p`). */
    recursive?: boolean;
  };
  /** The unique identifier of the session to create the directory in. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createSessionDirectory(input: CreateSessionDirectoryInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_session_directory", input);
}
