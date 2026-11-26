// Vercel.list_bulk_redirects: List a project's bulk redirect rules, optionally selecting a version, filtering rules, or comparing versions. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListBulkRedirectsInput = {
  diff?: boolean | "only";
  page?: number;
  perPage?: number;
  projectId: string;
  q?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  sortBy?: "source" | "destination" | "statusCode";
  sortOrder?: "asc" | "desc";
  /** Team ID to use for this operation. */
  teamId?: string;
  versionId?: string;
};

export function listBulkRedirects(input: ListBulkRedirectsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_bulk_redirects", input);
}
