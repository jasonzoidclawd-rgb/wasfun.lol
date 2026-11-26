// Claude_Docs.batch: Create a doc, or apply several operations to one doc atomically. [can change data]
import { callMCPTool } from "../../client.ts";

export type BatchInput = {
  batch?: Array<unknown>;
  container?: {
    create?: Record<string, unknown>;
    id?: string;
    kind: string;
  };
  opId?: string;
  verbose?: boolean;
};

export function batch(input: BatchInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "batch", input);
}
