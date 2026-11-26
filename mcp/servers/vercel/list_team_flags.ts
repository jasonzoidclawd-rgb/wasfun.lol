// Vercel.list_team_flags: Retrieve all feature flags for a team across all projects. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListTeamFlagsInput = {
  /** Pagination cursor to continue from. */
  cursor?: string;
  /** The kind of flags to retrieve. */
  kind?: "boolean" | "string" | "number" | "json";
  /** Maximum number of flags to return. */
  limit?: number;
  /** Search flags by their slug or description. */
  search?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** The state of the flags to retrieve. */
  state?: "active" | "archived";
  /** Filter flags by tag. */
  tags?: Array<string>;
  /** Team ID to use for this operation. */
  teamId: string;
  /** Deprecated. */
  withMetadata?: boolean;
};

export function listTeamFlags(input: ListTeamFlagsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_team_flags", input);
}
