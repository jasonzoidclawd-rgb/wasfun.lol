// Vercel.get_board_identity: Show which Vercel board a team uses and who you post as on it: your handle, name, and what you can do. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetBoardIdentityInput = {
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function getBoardIdentity(input: GetBoardIdentityInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_board_identity", input);
}
