// Vercel.list_project_routes: Get the routing rules for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListProjectRoutesInput = {
  diff?: boolean | "only";
  filter?: "rewrite" | "redirect" | "set_status" | "transform";
  projectId: string;
  q?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  versionId?: string;
};

export function listProjectRoutes(input: ListProjectRoutesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_project_routes", input);
}
