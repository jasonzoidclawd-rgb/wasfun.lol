// Vercel.create_flags_project_connection: Grant a consumer project read and evaluate access to the source project’s flags across environments. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateFlagsProjectConnectionInput = {
  /** The project id or name */
  projectIdOrName: string;
  requestBody: {
    /** The project in the same team that may read the flags of this project */
    consumerProjectId: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createFlagsProjectConnection(input: CreateFlagsProjectConnectionInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_flags_project_connection", input);
}
