// Vercel.accept_project_transfer_request: Accept a project ownership transfer into the selected team using its request code. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AcceptProjectTransferRequestInput = {
  /** The code of the project transfer request. */
  code: string;
  requestBody?: {
    acceptedPolicies?: Record<string, {
        eula: string;
        privacy: string;
      }>;
    /** The desired name for the project */
    newProjectName?: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function acceptProjectTransferRequest(input: AcceptProjectTransferRequestInput): Promise<unknown> {
  return callMCPTool("Vercel", "accept_project_transfer_request", input);
}
