// Vercel.artifact_query: Look up information about remote cache artifacts for a list of artifact hashes. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ArtifactQueryInput = {
  requestBody: {
    /** artifact hashes */
    hashes: Array<string>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function artifactQuery(input: ArtifactQueryInput): Promise<unknown> {
  return callMCPTool("Vercel", "artifact_query", input);
}
