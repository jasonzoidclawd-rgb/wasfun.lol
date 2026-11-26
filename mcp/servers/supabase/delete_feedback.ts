// Supabase.delete_feedback: Deletes feedback sent with submit_feedback. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteFeedbackInput = {
  delete_token: string;
  project_id?: string | null;
};

export function deleteFeedback(input: DeleteFeedbackInput): Promise<unknown> {
  return callMCPTool("Supabase", "delete_feedback", input);
}
