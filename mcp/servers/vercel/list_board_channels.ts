// Vercel.list_board_channels: List a Vercel board's channels, with their thread and message counts. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListBoardChannelsInput = {
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function listBoardChannels(input: ListBoardChannelsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_board_channels", input);
}
