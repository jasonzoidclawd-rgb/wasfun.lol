// Vercel.write_session_files: Upload files to a session's filesystem as a base64-encoded gzipped tarball (.tar.gz) in requestBody. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type WriteSessionFilesInput = {
  /** A base64-encoded gzipped tarball to extract. */
  requestBody: string;
  /** The unique identifier of the session to write files to. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** The target directory where the tarball contents will be extracted. */
  xCwd?: string;
};

export function writeSessionFiles(input: WriteSessionFilesInput): Promise<unknown> {
  return callMCPTool("Vercel", "write_session_files", input);
}
