// Vercel.update_flag_segment: Update an existing feature flag segment. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateFlagSegmentInput = unknown;

export function updateFlagSegment(input: UpdateFlagSegmentInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_flag_segment", input);
}
