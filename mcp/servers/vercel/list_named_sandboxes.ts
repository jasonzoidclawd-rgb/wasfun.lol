// Vercel.list_named_sandboxes: List named sandboxes in a project, sorted by creation time or name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListNamedSandboxesInput = {
  /** Opaque pagination cursor from a previous response. */
  cursor?: string;
  /** Maximum number of named sandboxes to return in the response. */
  limit?: number;
  /** Filter named sandboxes whose name starts with this prefix. */
  namePrefix?: string;
  /** The unique identifier or name of the project to list named sandboxes for. */
  project: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Field to sort by. */
  sortBy?: "createdAt" | "name" | "statusUpdatedAt" | "currentSnapshotId";
  /** Sort direction. */
  sortOrder?: "asc" | "desc";
  /** Filter named sandboxes by status. */
  status?: "running" | "stopping" | "stopped";
  /** Filter sandboxes by tag. */
  tags?: string | Array<string>;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listNamedSandboxes(input: ListNamedSandboxesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_named_sandboxes", input);
}
