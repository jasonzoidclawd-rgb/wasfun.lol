// Vercel.add_toolbar_reaction: Add an emoji reaction, as the authenticated user, to a message in a toolbar thread. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AddToolbarReactionInput = {
  /** The emoji character to add as a reaction (e.g. */
  emoji: string;
  /** ID of the message to react to, from the messages returned by get_toolbar_thread or list_toolbar_threads. */
  messageId: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** ID of the toolbar thread containing the message, from the id of a thread returned by list_toolbar_threads or get_toolbar_thread. */
  threadId: string;
};

export function addToolbarReaction(input: AddToolbarReactionInput): Promise<unknown> {
  return callMCPTool("Vercel", "add_toolbar_reaction", input);
}
