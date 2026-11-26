// Claude_Docs.create: Create one object in a doc: a tab, its contents, a comment, an upload record. [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateInput = {
  artifact?: string;
  container?: {
    id: string;
    kind: string;
    version?: string;
  };
  engine?: string;
  object: "file" | "node" | "utterance" | "enum" | "blob";
  opId?: string;
  payload: Record<string, unknown> | string;
  verbose?: boolean;
};

export function create(input: CreateInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "create", input);
}
