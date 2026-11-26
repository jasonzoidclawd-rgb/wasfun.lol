// Vercel.add_project_domain: Add a domain to a project by domain name, optionally with a git branch, custom environment, or redirect target. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AddProjectDomainInput = {
  /** The unique project identifier or the project name */
  idOrName: string;
  requestBody: {
    /** The unique custom environment identifier within the project */
    customEnvironmentId?: string;
    gitBranch?: string | null;
    /** The project domain name */
    name: string;
    redirect?: string | null;
    redirectStatusCode?: null | 301 | 302 | 307 | 308 | null;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function addProjectDomain(input: AddProjectDomainInput): Promise<unknown> {
  return callMCPTool("Vercel", "add_project_domain", input);
}
