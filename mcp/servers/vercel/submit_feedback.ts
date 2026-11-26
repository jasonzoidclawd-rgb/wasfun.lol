// Vercel.submit_feedback: Send a bug report, friction note, or feature request to the Vercel team when the user wants to give Vercel feedback. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SubmitFeedbackInput = unknown;

export function submitFeedback(input: SubmitFeedbackInput): Promise<unknown> {
  return callMCPTool("Vercel", "submit_feedback", input);
}
