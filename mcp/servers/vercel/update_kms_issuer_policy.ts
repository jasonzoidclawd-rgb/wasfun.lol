// Vercel.update_kms_issuer_policy: Update an existing KMS issuer policy's environments or token claims. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateKmsIssuerPolicyInput = unknown;

export function updateKmsIssuerPolicy(input: UpdateKmsIssuerPolicyInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_kms_issuer_policy", input);
}
