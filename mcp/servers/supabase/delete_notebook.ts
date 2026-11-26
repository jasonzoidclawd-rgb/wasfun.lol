// Supabase.delete_notebook: Deletes a notebook from a Supabase project, removing it for everyone with access to the project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteNotebookInput = {
  /** The id of the notebook to delete */
  notebook_id: string;
  project_id: string;
};

export function deleteNotebook(input: DeleteNotebookInput): Promise<unknown> {
  return callMCPTool("Supabase", "delete_notebook", input);
}
