// Vercel.create_sdk_key: Create an SDK key for a project's feature flags, for a given key type (server, mobile, or client) and environment, with an optional label. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateSdkKeyInput = {
  /** The project id or name */
  projectIdOrName: string;
  requestBody?: {
    environment: string;
    label?: string;
    sdkKeyType: "server" | "mobile" | "client";
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createSdkKey(input: CreateSdkKeyInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_sdk_key", input);
}
