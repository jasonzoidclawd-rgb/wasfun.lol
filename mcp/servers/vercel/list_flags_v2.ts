// Vercel.list_flags_v2: Search a project's feature flags page by page; built for projects with many flags. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListFlagsV2Input = {
  /** Filter flags by the id of the entity that created them (a user or team id). */
  createdBy?: string;
  /** Pagination cursor to continue from. */
  cursor?: string;
  /** Whether to include Marketplace experimentation items in the paginated response. */
  includeMarketplaceFlags?: boolean;
  /** Maximum number of flags to return. */
  limit?: number;
  /** Filter flags by maintainer user id. */
  maintainerIds?: Array<string>;
  /** The project id or name */
  projectIdOrName: string;
  /** Search flags by their slug or description. */
  search?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** The state of the flags to retrieve. */
  state?: "active" | "archived";
  /** Filter flags by tag. */
  tags?: Array<string>;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listFlagsV2(input: ListFlagsV2Input): Promise<unknown> {
  return callMCPTool("Vercel", "list_flags_v2", input);
}
