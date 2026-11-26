// github.get_commit: Get details for a commit from a GitHub repository
import { callMCPTool } from "../../client.ts";

export type GetCommitInput = {
  /** Level of detail to include for changed files. */
  detail?: "none" | "stats" | "full_patch";
  /** Repository owner */
  owner: string;
  /** Page number for pagination (min 1) */
  page?: number;
  /** Results per page for pagination (min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
  /** Commit SHA, branch name, or tag name */
  sha: string;
};

export function getCommit(input: GetCommitInput): Promise<unknown> {
  return callMCPTool("github", "get_commit", input);
}
