// github.get_me: Get details of the authenticated GitHub user.
import { callMCPTool } from "../../client.ts";

export type GetMeInput = Record<string, unknown>;

export function getMe(input: GetMeInput): Promise<unknown> {
  return callMCPTool("github", "get_me", input);
}
