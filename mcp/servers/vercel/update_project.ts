// Vercel.update_project: Update settings of a project by ID or name, such as build, install, and output settings, framework, root directory, deployment protection, and preview settings. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateProjectInput = unknown;

export function updateProject(input: UpdateProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_project", input);
}
