// Claude_Docs.query: List a tab's or a doc's comment history (threads, replies, resolves).
import { callMCPTool } from "../../client.ts";

export type QueryInput = {
  container?: {
    id: string;
    kind: string;
    version?: string;
  };
  object?: "utterance";
  payload?: Record<string, unknown> | string;
};

export function query(input: QueryInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "query", input);
}
