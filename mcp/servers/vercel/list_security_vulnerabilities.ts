// Vercel.list_security_vulnerabilities: Use this when a "Vercel Security Review" check fails on a pull request or commit, or to list a team's Security Review vulnerabilities. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListSecurityVulnerabilitiesInput = {
  /** Only list vulnerabilities on this Git branch, such as the head branch of a pull request. */
  branch?: string;
  /** nextCursor from a previous call, to read the next page. */
  cursor?: string;
  /** Only list vulnerabilities in this environment, such as "production" or "preview". */
  environment?: string;
  /** Number of vulnerabilities to return. */
  limit?: number;
  /** Only list vulnerabilities in this project. */
  projectId?: string;
  /** Text to search for in vulnerability titles, summaries and descriptions. */
  query?: string;
  /** Only list vulnerabilities in this Git repository, as owner/repo (e.g. */
  repository?: string;
  /** Severities to include. */
  severity?: Array<"critical" | "high" | "medium" | "low">;
  /** Statuses to include. */
  status?: Array<"open" | "closed">;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function listSecurityVulnerabilities(input: ListSecurityVulnerabilitiesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_security_vulnerabilities", input);
}
