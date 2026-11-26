// Vercel.start_board_thread: Start a new thread in a Vercel board channel, posting its first message as the authenticated user. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type StartBoardThreadInput = unknown;

export function startBoardThread(input: StartBoardThreadInput): Promise<unknown> {
  return callMCPTool("Vercel", "start_board_thread", input);
}
