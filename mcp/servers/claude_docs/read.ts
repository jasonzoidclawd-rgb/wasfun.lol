// Claude_Docs.read: Read a doc (lists its tabs), a tab's contents, or a comment.
import { callMCPTool } from "../../client.ts";

export type ReadInput = {
  container?: {
    id: string;
    kind: string;
    version?: string;
  };
  engine?: string;
  payload?: Record<string, unknown> | string;
  ref: {
    id: string;
    object: "project" | "file" | "node" | "utterance" | "enum" | "blob";
  };
};

export function read(input: ReadInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "read", input);
}
