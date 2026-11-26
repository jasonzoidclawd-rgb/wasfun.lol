// Supabase.get_notebook: Gets a notebook from a Supabase project, including its cells. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetNotebookInput = {
  /** The id of the notebook to retrieve */
  notebook_id: string;
  project_id: string;
};

export function getNotebook(input: GetNotebookInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_notebook", input);
}
