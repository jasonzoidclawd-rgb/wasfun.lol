// Vercel.get_kms_issuer: Retrieve a single KMS issuer by its ID for the selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetKmsIssuerInput = {
  /** The ID of the issuer. */
  issuerId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getKmsIssuer(input: GetKmsIssuerInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_kms_issuer", input);
}
