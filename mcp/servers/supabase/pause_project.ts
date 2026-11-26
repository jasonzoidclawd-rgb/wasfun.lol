// Supabase.pause_project: Pauses a Supabase project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type PauseProjectInput = {
  project_id: string;
};

export function pauseProject(input: PauseProjectInput): Promise<unknown> {
  return callMCPTool("Supabase", "pause_project", input);
}
