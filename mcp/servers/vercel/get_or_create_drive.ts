// Vercel.get_or_create_drive: Use this when provisioning a persistent Vercel Drive or reopening one by name in the same project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetOrCreateDriveInput = {
  /** Name for the drive. */
  name: string;
  requestBody?: {
    /** Maximum drive size in bytes. */
    maxSizeBytes?: number;
    /** The project ID or name to associate the drive with. */
    projectId?: string;
    /** Region where the drive is stored. */
    region?: "iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1";
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getOrCreateDrive(input: GetOrCreateDriveInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_or_create_drive", input);
}
