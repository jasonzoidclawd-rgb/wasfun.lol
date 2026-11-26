// Vercel.revoke_kms_signing_key: Immediately revoke a signing key that is already scheduled for revocation. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RevokeKmsSigningKeyInput = {
  /** The ID of the issuer. */
  issuerId: string;
  /** The ID of the signing key to revoke immediately. */
  keyId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function revokeKmsSigningKey(input: RevokeKmsSigningKeyInput): Promise<unknown> {
  return callMCPTool("Vercel", "revoke_kms_signing_key", input);
}
