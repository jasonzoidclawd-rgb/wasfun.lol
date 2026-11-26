// Vercel.list_event_types: Returns the list of user-facing event types with descriptions. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListEventTypesInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listEventTypes(input: ListEventTypesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_event_types", input);
}
