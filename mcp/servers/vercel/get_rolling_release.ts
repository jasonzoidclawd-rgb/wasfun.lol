// Vercel.get_rolling_release: Return the Rolling Release for a project, regardless of whether the rollout is active, aborted, or completed. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRollingReleaseInput = {
  /** Project ID or project name (URL-encoded) */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Filter by rolling release state */
  state?: "ACTIVE" | "COMPLETE" | "ABORTED";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getRollingRelease(input: GetRollingReleaseInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_rolling_release", input);
}
