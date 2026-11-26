// github.actions_run_trigger: Trigger GitHub Actions workflow operations, including running, re-running, cancelling workflow runs, and deleting workflow run logs. [can change data]
import { callMCPTool } from "../../client.ts";

export type ActionsRunTriggerInput = {
  /** Inputs the workflow accepts. */
  inputs?: Record<string, unknown>;
  /** The method to execute */
  method: "run_workflow" | "rerun_workflow_run" | "rerun_failed_jobs" | "cancel_workflow_run" | "delete_workflow_run_logs";
  /** Repository owner */
  owner: string;
  /** The git reference for the workflow. */
  ref?: string;
  /** Repository name */
  repo: string;
  /** The ID of the workflow run. */
  run_id?: number;
  /** The workflow ID (numeric) or workflow file name (e.g., main.yml, ci.yaml). */
  workflow_id?: string;
};

export function actionsRunTrigger(input: ActionsRunTriggerInput): Promise<unknown> {
  return callMCPTool("github", "actions_run_trigger", input);
}
