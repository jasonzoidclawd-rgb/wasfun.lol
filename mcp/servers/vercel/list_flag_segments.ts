// Vercel.list_flag_segments: List all feature flag segments for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListFlagSegmentsInput = {
  /** The project id or name */
  projectIdOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Whether to include metadata */
  withMetadata?: boolean;
};

export function listFlagSegments(input: ListFlagSegmentsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_flag_segments", input);
}
