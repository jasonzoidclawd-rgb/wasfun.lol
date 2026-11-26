// Vercel.record_events: Record remote cache usage events. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RecordEventsInput = {
  requestBody: Array<{
      /** The time taken to generate the artifact. */
      duration?: number;
      /** One of `HIT` or `MISS`. */
      event: "HIT" | "MISS";
      /** The artifact hash */
      hash: string;
      /** A UUID (universally unique identifer) for the session that generated this event. */
      sessionId: string;
      /** One of `LOCAL` or `REMOTE`. */
      source: "LOCAL" | "REMOTE";
    }>;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** The continuous integration or delivery environment where this artifact is downloaded. */
  xArtifactClientCi?: string;
  /** 1 if the client is an interactive shell. */
  xArtifactClientInteractive?: number;
};

export function recordEvents(input: RecordEventsInput): Promise<unknown> {
  return callMCPTool("Vercel", "record_events", input);
}
