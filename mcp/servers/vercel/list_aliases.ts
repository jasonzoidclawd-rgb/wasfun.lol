// Vercel.list_aliases: Retrieves a list of aliases for the authenticated User or Team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAliasesInput = {
  /** Get only aliases of the given domain name */
  domain?: Array<string> | string;
  /** Get only aliases created after the provided timestamp */
  from?: number;
  /** Maximum number of aliases to list from a request */
  limit?: number;
  /** Filter aliases from the given `projectId` */
  projectId?: string;
  /** Get aliases that would be rolled back for the given deployment */
  rollbackDeploymentId?: string;
  /** Get aliases created after this JavaScript timestamp */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get aliases created before this JavaScript timestamp */
  until?: number;
};

export function listAliases(input: ListAliasesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_aliases", input);
}
