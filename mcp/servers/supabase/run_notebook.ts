// Supabase.run_notebook: Runs up to 50 database and log query cells in a notebook, in notebook order, and returns each cell's rows, error, or skipped reason with its cell_id. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RunNotebookInput = {
  /** Optional cell ids from get_notebook. */
  cells?: Array<string>;
  /** The `updated_at` returned by `get_notebook`. */
  expected_updated_at: string;
  /** The id of the notebook to run */
  notebook_id: string;
  project_id: string;
};

export function runNotebook(input: RunNotebookInput): Promise<unknown> {
  return callMCPTool("Supabase", "run_notebook", input);
}
