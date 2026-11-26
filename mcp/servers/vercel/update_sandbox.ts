// Vercel.update_sandbox: Update a named sandbox's configuration, such as resources, runtime, timeout, persistence, snapshot retention, or network policy. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateSandboxInput = {
  /** The sandbox to update. */
  name: string;
  /** The project ID that owns the named sandbox. */
  projectId?: string;
  requestBody?: {
    /** The snapshot ID to set as the current snapshot. */
    currentSnapshotId?: string;
    /** Default environment variables for the sandbox. */
    env?: Record<string, string>;
    /** The regions the sandbox falls back to when it cannot be created in `region`. */
    failoverRegions?: Array<"iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1">;
    /** Protect the N most recent snapshots with different expiration/deletion behavior. */
    keepLastSnapshots?: string | {
        /** Number of most recent snapshots to keep. */
        count: number;
        /** Whether to immediately delete evicted snapshots. */
        deleteEvicted?: boolean;
        /** Expiration time in milliseconds for kept snapshots. */
        expiration?: unknown | number;
      };
    /** Drives to mount to the sandbox at the provided path. */
    mounts?: Record<string, {
        /** Name of the drive to mount. */
        drive: string;
        /** Mount the drive as read-write, or as a read-only snapshot. */
        mode?: "snapshot" | "read-write";
      }>;
    /** The Connect network id for the target Secure Compute private network. */
    networkId?: string;
    networkPolicy?: {
        /** List of IP address ranges (in CIDR notation) the sandbox is allowed to connect to. */
        allowedCIDRs?: Array<string>;
        /** List of domain names the sandbox is allowed to connect to. */
        allowedDomains?: Array<string>;
        /** List of IP address ranges (in CIDR notation) the sandbox is blocked from connecting to. */
        deniedCIDRs?: Array<string>;
        /** HTTP header injection rules for outgoing requests matching specific domains. */
        injectionRules?: Array<{
            /** The domain (or pattern) of requests to add headers for. */
            domain: string;
            /** HTTP headers to inject into requests for this domain. */
            headers: Record<string, unknown>;
            /** Optional L7 match. */
            match?: {
              /** Header matchers. */
              headers?: unknown;
              /** HTTP methods to match. */
              method?: unknown;
              /** Match on the request path. */
              path?: unknown;
              /** Query-string entry matchers. */
              queryString?: unknown;
            };
          }>;
        /** The network access policy mode. */
        mode: "allow-all" | "deny-all" | "custom" | "default-allow" | "default-deny";
      } | {
        allow?: Array<string> | Record<string, Array<unknown>>;
        subnets?: {
          allow?: Array<string>;
          deny?: Array<string>;
        };
      };
    /** Whether the sandbox persists its state across restarts via automatic snapshots. */
    persistent?: boolean;
    /** List of ports to expose from the sandbox. */
    ports?: Array<number>;
    /** The Vercel region in which to create the sandbox. */
    region?: "iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1";
    /** Resources to define the VM */
    resources?: {
      /** The amount of memory in megabytes to allocate to the sandbox. */
      memory?: number;
      /** The number of virtual CPUs to allocate to the sandbox. */
      vcpus?: number;
    };
    /** The runtime environment for the sandbox. */
    runtime?: "node22" | "node24" | "node26" | "python3.13";
    /** Default snapshot expiration time in milliseconds. */
    snapshotExpiration?: unknown | number;
    /** Key-value tags to associate with the sandbox. */
    tags?: Record<string, string>;
    /** Maximum duration in milliseconds that the sandbox can run before being automatically stopped. */
    timeout?: number;
  };
  /** Whether to automatically resume a stopped named sandbox by creating a new instance from its snapshot. */
  resume?: boolean;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function updateSandbox(input: UpdateSandboxInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_sandbox", input);
}
