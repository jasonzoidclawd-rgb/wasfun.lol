// Vercel.list_certs: List the SSL certificates for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListCertsInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listCerts(input: ListCertsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_certs", input);
}
