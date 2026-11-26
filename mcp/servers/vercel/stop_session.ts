// Vercel.stop_session: Stops a running session and releases its allocated resources. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type StopSessionInput = unknown;

export function stopSession(input: StopSessionInput): Promise<unknown> {
  return callMCPTool("Vercel", "stop_session", input);
}
