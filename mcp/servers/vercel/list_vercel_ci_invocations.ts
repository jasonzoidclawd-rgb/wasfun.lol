// Vercel.list_vercel_ci_invocations: List Vercel CI invocations for a team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListVercelCiInvocationsInput = {
  /** GitHub author login. */
  author?: string;
  authorGitHubId?: string;
  /** Branch name (e.g., \"main\"). */
  branchName?: string;
  conclusion?: Array<"succeeded" | "failed" | "skipped">;
  createdAfter?: number;
  createdBefore?: number;
  /** Pagination cursor from a previous response. */
  cursor?: string;
  /** Number of results per page (default: 20, max: 100). */
  limit?: number;
  /** Repository provider (e.g., \"github\"). */
  provider?: "github" | "gitlab" | "bitbucket" | "vercel";
  /** Repository slug (e.g., \"vercel/next.js\"). */
  repository?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Snapshot/commit hash. */
  snapshot?: string;
  source?: Array<"vercel-ci" | "vercel-native-checks">;
  status?: Array<"new" | "skipped" | "bootstrapping" | "bootstrapping_failed" | "snapshotted" | "sandbox_named" | "jobs_on_hive_clone_dispatched" | "jobs_on_hive_dispatched" | "jobs_on_hive_completed" | "jobs_on_hive_failed" | "awaiting_jobs" | "completed">;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listVercelCiInvocations(input: ListVercelCiInvocationsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_vercel_ci_invocations", input);
}
