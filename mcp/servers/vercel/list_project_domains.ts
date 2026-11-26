// Vercel.list_project_domains: List the domains attached to a project, identified by ID or name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListProjectDomainsInput = {
  /** The unique custom environment identifier within the project */
  customEnvironmentId?: string;
  /** Filters domains based on specific branch. */
  gitBranch?: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Maximum number of domains to list from a request (max 100). */
  limit?: number;
  /** Domains sort order by createdAt */
  order?: "ASC" | "DESC";
  /** Filters only production domains when set to `true`. */
  production?: "true" | "false";
  /** Filters domains based on their redirect target. */
  redirect?: string;
  /** Excludes redirect project domains when "false". */
  redirects?: "true" | "false";
  /** Get domains created after this JavaScript timestamp. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Filters on the target of the domain. */
  target?: "production" | "preview";
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Get domains created before this JavaScript timestamp. */
  until?: number;
  /** Filters domains based on their verification status. */
  verified?: "true" | "false";
};

export function listProjectDomains(input: ListProjectDomainsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_project_domains", input);
}
