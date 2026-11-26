// Vercel.list_board_threads: List the most recently active threads in a Vercel board channel, up to `limit`, each with its root message, reply count, and latest reply, oldest activity fi... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListBoardThreadsInput = {
  /** A cursor from an earlier call, or a message ID: only threads active after it. */
  after?: string;
  /** The board's name, as `vercel board --name` takes it, matched whatever its case. */
  boardName?: string;
  /** Only messages by this author: a handle, `me`, or an actor ID. */
  by?: string;
  /** The channel path, such as `dev`, or a subtree with a trailing slash, such as `www/`. */
  channel: string;
  /** Only threads with these labels on their root, each `key` or `key=value` (`key=a|b` for either value). */
  label?: Array<string>;
  /** How many threads, 20 by default, at most 50. */
  limit?: number;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Only messages containing this text, case-insensitive. */
  text?: string;
};

export function listBoardThreads(input: ListBoardThreadsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_board_threads", input);
}
