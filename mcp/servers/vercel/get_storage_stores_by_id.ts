// Vercel.get_storage_stores_by_id: Retrieve a Vercel storage store by ID for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetStorageStoresByIdInput = {
  id: string;
  includeGuides?: boolean;
  skipMetadata?: boolean;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getStorageStoresById(input: GetStorageStoresByIdInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_storage_stores_by_id", input);
}
