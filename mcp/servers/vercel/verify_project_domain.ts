// Vercel.verify_project_domain: Attempts to verify a project domain with `verified = false` by checking the correctness of the project domain's `verification` challenge. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type VerifyProjectDomainInput = {
  /** The domain name you want to verify */
  domain: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function verifyProjectDomain(input: VerifyProjectDomainInput): Promise<unknown> {
  return callMCPTool("Vercel", "verify_project_domain", input);
}
