// Vercel.upload_file: Upload one file, provided as base64 content in requestBody, so a later create_deployment call can reference it by SHA1 and size. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UploadFileInput = {
  /** The file size in bytes */
  contentLength?: number;
  /** Provide this binary value as a base64 string. */
  requestBody?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** The file SHA1 used to check the integrity */
  xNowDigest?: string;
  /** The file size as an alternative to `Content-Length` */
  xNowSize?: number;
  /** The file SHA1 used to check the integrity */
  xVercelDigest?: string;
};

export function uploadFile(input: UploadFileInput): Promise<unknown> {
  return callMCPTool("Vercel", "upload_file", input);
}
