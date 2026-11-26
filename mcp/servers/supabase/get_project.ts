// Supabase.get_project: Gets details for a Supabase project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectInput = {
  /** The project ID */
  id: string;
};

export function getProject(input: GetProjectInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_project", input);
}
