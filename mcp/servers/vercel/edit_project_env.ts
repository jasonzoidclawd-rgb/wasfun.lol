// Vercel.edit_project_env: Edit an existing environment variable of a project, identified by project ID or name and variable ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type EditProjectEnvInput = {
  /** The unique environment variable identifier */
  id: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  requestBody: {
    /** A comment to add context on what this env var is for */
    comment?: string;
    /** The custom environments that the environment variable should be synced to */
    customEnvironmentIds?: Array<string>;
    gitBranch?: string | null;
    /** The name of the environment variable */
    key?: string;
    /** The target environment of the environment variable */
    target?: Array<"production" | "preview" | "development">;
    /** The type of environment variable */
    type?: "system" | "encrypted" | "plain" | "sensitive";
    /** The value of the environment variable */
    value?: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function editProjectEnv(input: EditProjectEnvInput): Promise<unknown> {
  return callMCPTool("Vercel", "edit_project_env", input);
}
