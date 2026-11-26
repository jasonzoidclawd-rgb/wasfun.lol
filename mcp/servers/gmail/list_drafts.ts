// Gmail.list_drafts: Lists draft emails from the authenticated user's Gmail account, optionally filtered by a query string.
import { callMCPTool } from "../../client.ts";

export type ListDraftsInput = {
  /** Optional. */
  pageSize?: number;
  /** Optional. */
  pageToken?: string;
  /** Optional. */
  query?: string;
  /** Optional. */
  view?: "DRAFT_VIEW_UNSPECIFIED" | "DRAFT_VIEW_METADATA_ONLY" | "DRAFT_VIEW_FULL";
};

export function listDrafts(input: ListDraftsInput): Promise<unknown> {
  return callMCPTool("Gmail", "list_drafts", input);
}
