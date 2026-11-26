// Vercel.search_domains: Get registration availability and pricing for 1-200 exact domain names. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type SearchDomainsInput = {
  requestBody: {
    /** an array of at most 200 item(s) */
    domains: Array<string>;
  };
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function searchDomains(input: SearchDomainsInput): Promise<unknown> {
  return callMCPTool("Vercel", "search_domains", input);
}
