// Claude_Docs.guide: Docs guides: topic.instructions repeats the server instructions.
import { callMCPTool } from "../../client.ts";

export type GuideInput = {
  /** topic.<name> (instructions, index, editing, tabs, comments, charts, chart-definition, diagram, uploads, sharing, skill) or refusal.<code>; several per call i... */
  items?: Array<unknown>;
};

export function guide(input: GuideInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "guide", input);
}
