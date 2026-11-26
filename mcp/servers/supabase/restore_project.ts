// Supabase.restore_project: Restores a Supabase project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RestoreProjectInput = {
  project_id: string;
};

export function restoreProject(input: RestoreProjectInput): Promise<unknown> {
  return callMCPTool("Supabase", "restore_project", input);
}
