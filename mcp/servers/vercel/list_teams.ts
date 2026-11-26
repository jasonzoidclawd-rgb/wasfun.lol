// Vercel.list_teams: Get a paginated list of all the Teams the authenticated User is a member of.
import { callMCPTool } from "../../client.ts";

export type ListTeamsInput = {
  /** Maximum number of Teams which may be returned. */
  limit?: number;
  /** Timestamp (in milliseconds) to only include Teams created since then. */
  since?: number;
  /** Timestamp (in milliseconds) to only include Teams created until then. */
  until?: number;
};

export function listTeams(input: ListTeamsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_teams", input);
}
