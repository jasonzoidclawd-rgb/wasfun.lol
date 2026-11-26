// Vercel.get_session: Retrieves detailed information about a specific session, including its current status, resource configuration, and exposed routes. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetSessionInput = {
  /** The unique identifier of the session to retrieve. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getSession(input: GetSessionInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_session", input);
}
