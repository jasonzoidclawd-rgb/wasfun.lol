// Vercel.create_kms_signing_key: Generate a new signing key server-side for an existing KMS issuer ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateKmsSigningKeyInput = {
  /** The ID of the issuer. */
  issuerId: string;
  requestBody?: {
    /** Whether the new key is activated automatically after its public key has propagated, or manually via the activate endpoint. */
    activation?: "automatic" | "manual";
    /** For automatic activation, how many hours after activation the previous signing key should stop being used. */
    revokePreviousAfterHours?: number;
    /** Deprecated. */
    revokePreviousAt?: string | number;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createKmsSigningKey(input: CreateKmsSigningKeyInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_kms_signing_key", input);
}
