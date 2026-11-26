// Vercel.list_flags: List a project's feature flags. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListFlagsInput = {
  /** Pagination cursor to continue from. */
  cursor?: string;
  /** Maximum number of flags to return. */
  limit?: number;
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
  /** Deprecated. */
  withMetadata?: boolean;
};

export function listFlags(input: ListFlagsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_flags", input);
}
