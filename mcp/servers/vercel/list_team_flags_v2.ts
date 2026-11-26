// Vercel.list_team_flags_v2: Retrieve all feature flags for a team across all projects. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListTeamFlagsV2Input = {
  /** Filter flags by the id of the entity that created them (a user or team id). */
  createdBy?: string;
  /** Pagination cursor to continue from. */
  cursor?: string;
  /** Whether to include Marketplace experimentation items in the paginated response. */
  includeMarketplaceFlags?: boolean;
  /** The kind of flags to retrieve. */
  kind?: "boolean" | "string" | "number" | "json";
  /** Maximum number of flags to return. */
  limit?: number;
  /** Filter flags by maintainer user id. */
  maintainerIds?: Array<string>;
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
};

export function listTeamFlagsV2(input: ListTeamFlagsV2Input): Promise<unknown> {
  return callMCPTool("Vercel", "list_team_flags_v2", input);
}
