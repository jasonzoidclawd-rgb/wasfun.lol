// Supabase.list_notebooks: Lists the notebooks in a Supabase project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListNotebooksInput = {
  project_id: string;
};

export function listNotebooks(input: ListNotebooksInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_notebooks", input);
}
