// github.list_issues: List issues in a GitHub repository.
import { callMCPTool } from "../../client.ts";

export type ListIssuesInput = {
  /** Cursor for pagination. */
  after?: string;
  /** Order direction. */
  direction?: "ASC" | "DESC";
  /** Filter by custom issue field values. */
  field_filters?: Array<{
      /** Name of the custom field (e.g. */
      field_name: string;
      /** Value to filter on. */
      value: string;
    }>;
  /** Subset of fields to return for each issue. */
  fields?: Array<"number" | "title" | "body" | "state" | "user" | "labels" | "assignees" | "comments" | "created_at" | "updated_at" | "field_values">;
  /** Filter by labels */
  labels?: Array<string>;
  /** Order issues by field. */
  orderBy?: "CREATED_AT" | "UPDATED_AT" | "COMMENTS";
  /** Repository owner */
  owner: string;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
  /** Filter by date (ISO 8601 timestamp) */
  since?: string;
  /** Filter by state, by default both open and closed issues are returned when not provided */
  state?: "OPEN" | "CLOSED";
};

export function listIssues(input: ListIssuesInput): Promise<unknown> {
  return callMCPTool("github", "list_issues", input);
}
