// Vercel.get_observability_configuration_projects: Lists the projects that are currently configured as disabled for Observability Plus on a team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetObservabilityConfigurationProjectsInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getObservabilityConfigurationProjects(input: GetObservabilityConfigurationProjectsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_observability_configuration_projects", input);
}
