// Supabase.submit_feedback: Sends feedback about Supabase tools or documentation to the Supabase team. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SubmitFeedbackInput = {
  /** The feedback text, up to 1000 characters. */
  feedback: string;
  project_id?: string | null;
};

export function submitFeedback(input: SubmitFeedbackInput): Promise<unknown> {
  return callMCPTool("Supabase", "submit_feedback", input);
}
