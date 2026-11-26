// Supabase.get_project_url: Gets the API URL for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectUrlInput = {
  project_id: string;
};

export function getProjectUrl(input: GetProjectUrlInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_project_url", input);
}
