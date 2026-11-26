// Claude_Docs.delete: Delete a tab, a comment, or a whole doc (restorable, unlike the app's Delete). [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteInput = {
  container?: {
    id: string;
    kind: string;
    version?: string;
  };
  engine?: string;
  opId?: string;
  payload?: Record<string, unknown> | string;
  ref: {
    id: string;
    object: "project" | "file" | "node" | "utterance";
  };
  verbose?: boolean;
};

export function deleteTool(input: DeleteInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "delete", input);
}
