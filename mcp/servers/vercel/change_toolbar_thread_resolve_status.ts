// Vercel.change_toolbar_thread_resolve_status: Change the resolve status of a toolbar thread. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ChangeToolbarThreadResolveStatusInput = {
  /** Set to true to resolve the thread, false to unresolve it */
  resolved: boolean;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** ID of the toolbar thread to update, from the id of a thread returned by list_toolbar_threads or get_toolbar_thread. */
  threadId: string;
};

export function changeToolbarThreadResolveStatus(input: ChangeToolbarThreadResolveStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "change_toolbar_thread_resolve_status", input);
}
