// Vercel.issue_cert: Issue a new TLS certificate for the common names (domain names) listed in the cns input. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type IssueCertInput = {
  requestBody?: {
    /** The common names the cert should be issued for */
    cns?: Array<string>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function issueCert(input: IssueCertInput): Promise<unknown> {
  return callMCPTool("Vercel", "issue_cert", input);
}
