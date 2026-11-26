// Vercel.get_project_domain: Get project domain by project id/name and domain name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectDomainInput = {
  /** The project domain name */
  domain: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getProjectDomain(input: GetProjectDomainInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_project_domain", input);
}
