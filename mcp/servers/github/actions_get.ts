// github.actions_get: Get details about specific GitHub Actions resources.
import { callMCPTool } from "../../client.ts";

export type ActionsGetInput = {
  /** The method to execute */
  method: "get_workflow" | "get_workflow_run" | "get_workflow_job" | "download_workflow_run_artifact" | "get_workflow_run_usage" | "get_workflow_run_logs_url";
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
  /** The unique identifier of the resource. */
  resource_id: string;
};

export function actionsGet(input: ActionsGetInput): Promise<unknown> {
  return callMCPTool("github", "actions_get", input);
}
