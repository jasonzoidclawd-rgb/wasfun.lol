// Vercel.create_project_env: Create one or more environment variables for a project, each with a key, value, type, and target environments. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateProjectEnvInput = {
  /** The unique project identifier or the project name */
  idOrName: string;
  requestBody: {
        /** A comment to add context on what this environment variable is for */
        comment?: string;
        /** The custom environment IDs associated with the environment variable */
        customEnvironmentIds?: Array<string>;
        gitBranch?: string | null;
        /** The name of the environment variable */
        key: string;
        /** The target environment of the environment variable */
        target: Array<"production" | "preview" | "development">;
        /** The type of environment variable */
        type: "system" | "encrypted" | "plain" | "sensitive";
        /** The value of the environment variable */
        value: string;
      } | {
        /** A comment to add context on what this environment variable is for */
        comment?: string;
        /** The custom environment IDs associated with the environment variable */
        customEnvironmentIds: Array<string>;
        gitBranch?: string | null;
        /** The name of the environment variable */
        key: string;
        /** The target environment of the environment variable */
        target?: Array<"production" | "preview" | "development">;
        /** The type of environment variable */
        type: "system" | "encrypted" | "plain" | "sensitive";
        /** The value of the environment variable */
        value: string;
      } | Array<{
          /** A comment to add context on what this environment variable is for */
          comment?: string;
          /** The custom environment IDs associated with the environment variable */
          customEnvironmentIds?: Array<string>;
          gitBranch?: string | null;
          /** The name of the environment variable */
          key: string;
          /** The target environment of the environment variable */
          target: Array<"production" | "preview" | "development">;
          /** The type of environment variable */
          type: "system" | "encrypted" | "plain" | "sensitive";
          /** The value of the environment variable */
          value: string;
        } | {
          /** A comment to add context on what this environment variable is for */
          comment?: string;
          /** The custom environment IDs associated with the environment variable */
          customEnvironmentIds: Array<string>;
          gitBranch?: string | null;
          /** The name of the environment variable */
          key: string;
          /** The target environment of the environment variable */
          target?: Array<"production" | "preview" | "development">;
          /** The type of environment variable */
          type: "system" | "encrypted" | "plain" | "sensitive";
          /** The value of the environment variable */
          value: string;
        }>;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Allow override of environment variable if it already exists */
  upsert?: string;
};

export function createProjectEnv(input: CreateProjectEnvInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_project_env", input);
}
