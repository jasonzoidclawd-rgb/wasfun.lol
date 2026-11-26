// Vercel.stage_routes: Stage routing rules for a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type StageRoutesInput = unknown;

export function stageRoutes(input: StageRoutesInput): Promise<unknown> {
  return callMCPTool("Vercel", "stage_routes", input);
}
