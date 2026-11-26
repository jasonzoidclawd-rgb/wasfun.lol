// Vercel.list_domains: Retrieves a list of domains registered for the authenticated user or team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDomainsInput = {
  /** Maximum number of domains to list from a request. */
  limit?: number;
  /** Get domains created after this JavaScript timestamp. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get domains created before this JavaScript timestamp. */
  until?: number;
};

export function listDomains(input: ListDomainsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_domains", input);
}
