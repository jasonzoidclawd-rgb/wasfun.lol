// Vercel.get_toolbar_thread: Get a specific toolbar thread by ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetToolbarThreadInput = {
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** ID of the toolbar thread to retrieve, from the id of a thread returned by list_toolbar_threads. */
  threadId: string;
};

export function getToolbarThread(input: GetToolbarThreadInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_toolbar_thread", input);
}
