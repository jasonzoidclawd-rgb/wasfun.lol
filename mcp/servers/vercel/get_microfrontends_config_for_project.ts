// Vercel.get_microfrontends_config_for_project: Get the microfrontends config for a project by ID or name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetMicrofrontendsConfigForProjectInput = {
  /** The name or ID of the project */
  projectIdOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getMicrofrontendsConfigForProject(input: GetMicrofrontendsConfigForProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_microfrontends_config_for_project", input);
}
