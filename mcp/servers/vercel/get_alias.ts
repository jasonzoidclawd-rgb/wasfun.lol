// Vercel.get_alias: Retrieves an Alias for the given host name or alias ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAliasInput = {
  /** Get the alias only if it was created after the provided timestamp */
  from?: number;
  /** The alias or alias ID to be retrieved */
  idOrAlias: string;
  /** Get the alias only if it is assigned to the provided project ID */
  projectId?: string;
  /** Get the alias only if it was created after this JavaScript timestamp */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get the alias only if it was created before this JavaScript timestamp */
  until?: number;
};

export function getAlias(input: GetAliasInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_alias", input);
}
