// github.disable_pr_auto_merge: Disable auto-merge for a pull request that currently has it enabled. [can change data]
import { callMCPTool } from "../../client.ts";

export type DisablePrAutoMergeInput = {
  /** The repository owner (user or organization name). */
  owner: string;
  /** The pull request number. */
  pullNumber: number;
  /** The repository name. */
  repo: string;
};

export function disablePrAutoMerge(input: DisablePrAutoMergeInput): Promise<unknown> {
  return callMCPTool("github", "disable_pr_auto_merge", input);
}
