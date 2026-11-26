// github.enable_pr_auto_merge: Enable auto-merge for a pull request. [can change data]
import { callMCPTool } from "../../client.ts";

export type EnablePrAutoMergeInput = {
  /** The merge method to use when auto-merge fires. */
  mergeMethod?: "MERGE" | "SQUASH" | "REBASE";
  /** The repository owner (user or organization name). */
  owner: string;
  /** The pull request number. */
  pullNumber: number;
  /** The repository name. */
  repo: string;
};

export function enablePrAutoMerge(input: EnablePrAutoMergeInput): Promise<unknown> {
  return callMCPTool("github", "enable_pr_auto_merge", input);
}
