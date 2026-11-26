// Vercel.get_custom_environment: Get a project's custom environment by project ID or name and environment slug or ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetCustomEnvironmentInput = {
  /** The unique custom environment identifier within the project */
  environmentSlugOrId: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getCustomEnvironment(input: GetCustomEnvironmentInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_custom_environment", input);
}
