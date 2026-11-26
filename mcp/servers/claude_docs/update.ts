// Claude_Docs.update: Edit a tab's contents, rename a doc or tab, or change a stored value. [can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateInput = {
  answering?: string;
  container?: {
    id: string;
    kind: string;
    version?: string;
  };
  engine?: string;
  opId?: string;
  payload: Record<string, unknown> | string;
  ref: {
    id: string;
    object: "project" | "file" | "node" | "utterance" | "enum";
  };
  verbose?: boolean;
};

export function update(input: UpdateInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "update", input);
}
