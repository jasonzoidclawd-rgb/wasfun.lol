// Vercel.create_storage_stores_blob: Create a Vercel Blob store with a name, optional region, and public or private access (default public). [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateStorageStoresBlobInput = {
  requestBody?: {
    access?: "public" | "private";
    name: string;
    projectId?: string;
    region?: "arn1" | "bom1" | "cdg1" | "cle1" | "cpt1" | "dub1" | "dxb1" | "fra1" | "gru1" | "hkg1" | "hnd1" | "iad1" | "icn1" | "kix1" | "lhr1" | "pdx1" | "sfo1" | "sin1" | "syd1" | "yul1";
  };
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createStorageStoresBlob(input: CreateStorageStoresBlobInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_storage_stores_blob", input);
}
