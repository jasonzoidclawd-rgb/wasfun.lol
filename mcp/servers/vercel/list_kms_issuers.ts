// Vercel.list_kms_issuers: Retrieve the list of KMS issuers that belong to the authenticated team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListKmsIssuersInput = {
  /** Maximum number of issuers to return. */
  limit?: number;
  /** Continuation cursor to retrieve the next page of results. */
  next?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listKmsIssuers(input: ListKmsIssuersInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_kms_issuers", input);
}
