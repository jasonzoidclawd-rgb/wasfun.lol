// Vercel.list_sessions: List sandbox sessions in a project, optionally filtered by sandbox name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListSessionsInput = {
  /** Opaque pagination cursor from a previous response. */
  cursor?: string;
  /** Maximum number of sessions to return in the response. */
  limit?: number;
  /** Filter sessions by sandbox name. */
  name?: string;
  /** The unique identifier or name of the project to list sessions for. */
  project: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Sort direction for results by creation time. */
  sortOrder?: "asc" | "desc";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listSessions(input: ListSessionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_sessions", input);
}
