// Vercel.filter_project_envs: List the environment variables of a project, selected by project ID or name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type FilterProjectEnvsInput = {
  /** The unique custom environment identifier within the project */
  customEnvironmentId?: string;
  /** The custom environment slug (name) within the project */
  customEnvironmentSlug?: string;
  /** If true, the environment variable value will be decrypted */
  decrypt?: "true" | "false";
  /** If defined, the git branch of the environment variable to filter the results (must have target=preview) */
  gitBranch?: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** The source that is calling the endpoint. */
  source?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function filterProjectEnvs(input: FilterProjectEnvsInput): Promise<unknown> {
  return callMCPTool("Vercel", "filter_project_envs", input);
}
