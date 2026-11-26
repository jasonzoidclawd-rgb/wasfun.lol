// Gmail.list_labels: Lists all labels available in the authenticated user's Gmail account.
import { callMCPTool } from "../../client.ts";

export type ListLabelsInput = Record<string, unknown>;

export function listLabels(input: ListLabelsInput): Promise<unknown> {
  return callMCPTool("Gmail", "list_labels", input);
}
