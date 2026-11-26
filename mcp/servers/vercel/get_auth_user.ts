// Vercel.get_auth_user: Retrieves information related to the currently authenticated User. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAuthUserInput = Record<string, unknown>;

export function getAuthUser(input: GetAuthUserInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_auth_user", input);
}
