// Supabase.get_advisors: Gets a list of advisory notices for the Supabase project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAdvisorsInput = {
  project_id: string;
  /** The type of advisors to fetch */
  type: "security" | "performance" | "health";
};

export function getAdvisors(input: GetAdvisorsInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_advisors", input);
}
