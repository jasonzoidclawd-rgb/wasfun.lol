// Vercel.get_domain_project_domains: List all project domains associated with an apex domain owned by the authenticated account. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainProjectDomainsInput = {
  /** The apex domain name. */
  domain: string;
  /** Maximum number of project domains to list from a request. */
  limit?: number;
  /** Get project domains created after this JavaScript timestamp. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get project domains created before this JavaScript timestamp. */
  until?: number;
};

export function getDomainProjectDomains(input: GetDomainProjectDomainsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_project_domains", input);
}
