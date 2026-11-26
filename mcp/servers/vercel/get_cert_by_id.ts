// Vercel.get_cert_by_id: Get an SSL certificate by its certificate ID for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetCertByIdInput = {
  /** The cert id */
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getCertById(input: GetCertByIdInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_cert_by_id", input);
}
