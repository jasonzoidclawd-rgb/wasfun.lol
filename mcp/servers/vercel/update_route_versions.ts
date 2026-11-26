// Vercel.update_route_versions: Manage a project's routing rule version by ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateRouteVersionsInput = {
  projectId: string;
  requestBody?: {
    action: "promote" | "restore" | "discard";
    id: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function updateRouteVersions(input: UpdateRouteVersionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_route_versions", input);
}
