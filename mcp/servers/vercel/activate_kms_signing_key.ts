// Vercel.activate_kms_signing_key: Activate a pending signing key so the issuer starts signing with it. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ActivateKmsSigningKeyInput = {
  /** The ID of the issuer. */
  issuerId: string;
  /** The ID of the pending signing key to activate. */
  keyId: string;
  requestBody?: {
    /** How many hours after activation the previously-active key should stop being used. */
    revokePreviousAfterHours?: number;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function activateKmsSigningKey(input: ActivateKmsSigningKeyInput): Promise<unknown> {
  return callMCPTool("Vercel", "activate_kms_signing_key", input);
}
