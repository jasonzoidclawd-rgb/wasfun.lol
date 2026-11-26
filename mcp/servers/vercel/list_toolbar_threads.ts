// Vercel.list_toolbar_threads: List Vercel toolbar comment threads for a team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListToolbarThreadsInput = {
  /** Only return threads left on deployments built from this Git branch (for example main or a preview branch). */
  branch?: string;
  /** Maximum number of results to return. */
  limit?: number;
  /** Number of threads to skip, for paging through results. */
  offset?: number;
  /** Filter by page path (e.g. */
  page?: string;
  /** Only return threads left on deployments of this Vercel project. */
  projectId?: string;
  /** Search text in comments */
  search?: string;
  /** Whether to return resolved or unresolved threads. */
  status?: "resolved" | "unresolved";
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function listToolbarThreads(input: ListToolbarThreadsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_toolbar_threads", input);
}
