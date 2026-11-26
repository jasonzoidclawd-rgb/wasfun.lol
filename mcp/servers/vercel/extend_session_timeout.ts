// Vercel.extend_session_timeout: Extend the maximum execution time of a running session by a duration in milliseconds (minimum 1000). [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ExtendSessionTimeoutInput = {
  requestBody?: {
    /** The amount of time in milliseconds to add to the current timeout. */
    duration: number;
  };
  /** The unique identifier of the session to extend the timeout for. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function extendSessionTimeout(input: ExtendSessionTimeoutInput): Promise<unknown> {
  return callMCPTool("Vercel", "extend_session_timeout", input);
}
