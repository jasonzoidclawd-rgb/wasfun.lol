// Vercel.get_flag_segment: Retrieve a feature flag segment by ID or slug. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetFlagSegmentInput = {
  /** The project id or name */
  projectIdOrName: string;
  /** The segment slug */
  segmentIdOrSlug: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Whether to include metadata */
  withMetadata?: boolean;
};

export function getFlagSegment(input: GetFlagSegmentInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_flag_segment", input);
}
