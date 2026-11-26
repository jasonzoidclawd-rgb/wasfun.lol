// Vercel.update_kms_issuer: Update a KMS issuer's name or claims schema. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateKmsIssuerInput = unknown;

export function updateKmsIssuer(input: UpdateKmsIssuerInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_kms_issuer", input);
}
