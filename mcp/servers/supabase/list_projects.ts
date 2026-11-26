// Supabase.list_projects: Lists all Supabase projects for the user. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListProjectsInput = Record<string, unknown>;

export function listProjects(input: ListProjectsInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_projects", input);
}
