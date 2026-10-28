import { handleFeedback } from "@/lib/feedback/report";
import { createFeedbackDeps } from "@/lib/feedback/github";

export async function POST(request: Request): Promise<Response> {
  return handleFeedback(request, createFeedbackDeps());
}
