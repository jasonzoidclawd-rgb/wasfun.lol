// Vercel.list_promote_aliases: Get a list of aliases related to the last promote request with their mapping status [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListPromoteAliasesInput = {
  /** Filter results down to aliases that failed to map to the requested deployment */
  failedOnly?: boolean;
  /** Maximum number of aliases to list from a request (max 100). */
  limit?: number;
  projectId: string;
  /** Get aliases created after this epoch timestamp. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get aliases created before this epoch timestamp. */
  until?: number;
};

export function listPromoteAliases(input: ListPromoteAliasesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_promote_aliases", input);
}
