// Vercel.upload_artifact: Upload a remote cache artifact, provided as base64 content, stored under the given hash. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UploadArtifactInput = {
  /** The artifact size in bytes */
  contentLength: number;
  /** The artifact hash */
  hash: string;
  /** Provide this binary value as a base64 string. */
  requestBody: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** The continuous integration or delivery environment where this artifact was generated. */
  xArtifactClientCi?: string;
  /** 1 if the client is an interactive shell. */
  xArtifactClientInteractive?: number;
  /** A hash representing uncommitted changes in the working directory when this artifact was generated. */
  xArtifactDirtyHash?: string;
  /** The time taken to generate the uploaded artifact in milliseconds. */
  xArtifactDuration?: number;
  /** The SHA of the source control revision that generated this artifact. */
  xArtifactSha?: string;
  /** The base64 encoded tag for this artifact. */
  xArtifactTag?: string;
};

export function uploadArtifact(input: UploadArtifactInput): Promise<unknown> {
  return callMCPTool("Vercel", "upload_artifact", input);
}
