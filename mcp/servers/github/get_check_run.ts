// github.get_check_run: Fetch a single GitHub check run by ID, including its output text.
import { callMCPTool } from "../../client.ts";

export type GetCheckRunInput = {
  /** The numeric ID of the check run — the `check_run_id` field in the check_run event JSON. */
  checkRunId: number;
  /** The repository owner (user or organization name). */
  owner: string;
  /** The repository name. */
  repo: string;
  /** Raw-byte window size for output.text (default 4096, min 16, max 8192). */
  textLimit?: number;
  /** Byte offset into output.text to start from (default 0). */
  textOffset?: number;
};

export function getCheckRun(input: GetCheckRunInput): Promise<unknown> {
  return callMCPTool("github", "get_check_run", input);
}
