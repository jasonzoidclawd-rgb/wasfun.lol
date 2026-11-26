// github.actions_list: Tools for listing GitHub Actions resources.
import { callMCPTool } from "../../client.ts";

export type ActionsListInput = {
  /** The action to perform */
  method: "list_workflows" | "list_workflow_runs" | "list_workflow_jobs" | "list_workflow_run_artifacts";
  /** Repository owner */
  owner: string;
  /** Page number for pagination (default: 1) */
  page?: number;
  /** Results per page for pagination (default: 30, max: 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
  /** The unique identifier of the resource. */
  resource_id?: string;
  /** Filters for workflow jobs. */
  workflow_jobs_filter?: {
    /** Filters jobs by their completed_at timestamp */
    filter?: "latest" | "all";
  };
  /** Filters for workflow runs. */
  workflow_runs_filter?: {
    /** Filter to a specific GitHub user's workflow runs. */
    actor?: string;
    /** Filter workflow runs to a specific Git branch. */
    branch?: string;
    /** Filter workflow runs to a specific event type */
    event?: "branch_protection_rule" | "check_run" | "check_suite" | "create" | "delete" | "deployment" | "deployment_status" | "discussion" | "discussion_comment" | "fork" | "gollum" | "issue_comment" | "issues" | "label" | "merge_group" | "milestone" | "page_build" | "public" | "pull_request" | "pull_request_review" | "pull_request_review_comment" | "pull_request_target" | "push" | "registry_package" | "release" | "repository_dispatch" | "schedule" | "status" | "watch" | "workflow_call" | "workflow_dispatch" | "workflow_run";
    /** Filter workflow runs to only runs with a specific status */
    status?: "queued" | "in_progress" | "completed" | "requested" | "waiting";
  };
};

export function actionsList(input: ActionsListInput): Promise<unknown> {
  return callMCPTool("github", "actions_list", input);
}
