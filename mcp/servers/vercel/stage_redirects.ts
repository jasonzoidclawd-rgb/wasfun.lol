// Vercel.stage_redirects: Stage a new version of a project's bulk redirects from the provided redirect rules, and return the new version. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type StageRedirectsInput = unknown;

export function stageRedirects(input: StageRedirectsInput): Promise<unknown> {
  return callMCPTool("Vercel", "stage_redirects", input);
}
