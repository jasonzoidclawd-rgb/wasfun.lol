// Vercel.create_drain: Create a drain that forwards a team's log, trace, analytics, or speed-insights data to an external delivery destination (such as an HTTP endpoint or S3 bucke... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateDrainInput = {
  requestBody?: {
    delivery?: {
        compression?: "gzip" | "none";
        encoding: "json" | "ndjson";
        endpoint: string;
        headers: Record<string, string>;
        secret?: string;
        type: string;
      } | {
        encoding: "proto" | "json";
        endpoint: {
            traces: string;
          };
        headers: Record<string, string>;
        secret?: string;
        type: string;
      } | {
        compression: "none";
        encoding: "json" | "ndjson";
        endpoint: string;
        fileStructure: "hive";
        objectAcl?: "private" | "bucket-owner-read" | "bucket-owner-full-control";
        region: string;
        roleArn: string;
        serverSideEncryption?: "AES256" | "aws:kms" | "aws:kms:dsse";
        type: string;
      };
    filter?: {
      filter: {
          deployment?: {
            environments?: Array<unknown>;
          };
          log?: {
            sources?: Array<unknown>;
          };
          project?: {
            ids?: Array<unknown>;
          };
          type: string;
        } | {
          text: string;
          type: string;
        };
      version: string;
    };
    name: string;
    projectIds?: Array<string>;
    projects: "some" | "all";
    sampling?: Array<{
        /** Environment to apply sampling to */
        env?: "production" | "preview";
        /** Sampling rate from 0 to 1 (e.g., 0.1 for 10%) */
        rate: number;
        /** Request path prefix to apply the sampling rule to */
        requestPath?: string;
        type: string;
      }>;
    schemas: {
        log: {
          version: "v1";
        };
      } | {
        trace: {
          version: "v1";
        };
      } | {
        analytics: {
          version: "v1";
        };
      } | {
        speed_insights: {
          version: "v1";
        };
      };
    source?: unknown;
    transforms?: Array<{
        id: string;
      }>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createDrain(input: CreateDrainInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_drain", input);
}
