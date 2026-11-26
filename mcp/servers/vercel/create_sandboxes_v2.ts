// Vercel.create_sandboxes_v2: Creates a named sandbox environment. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateSandboxesV2Input = {
  requestBody: {
    /** CPU architecture. */
    architecture?: "amd64" | "arm64";
    /** Default environment variables for the sandbox. */
    env?: Record<string, string>;
    /** The regions the sandbox falls back to when it cannot be created in `region`. */
    failoverRegions?: Array<"iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1">;
    /** Image to use for the sandbox. */
    image?: string;
    /** Protect the N most recent snapshots with different expiration/deletion behavior. */
    keepLastSnapshots?: {
      /** Number of most recent snapshots to keep. */
      count: number;
      /** Whether to immediately delete evicted snapshots. */
      deleteEvicted?: boolean;
      /** Expiration time in milliseconds for kept snapshots. */
      expiration?: unknown | number;
    };
    /** List of drives to mount to the sandbox at the provided path. */
    mounts?: Record<string, {
        /** Name of the drive to mount. */
        drive: string;
        /** Mount the drive as read-write, or as a read-only snapshot. */
        mode?: "snapshot" | "read-write";
      }>;
    /** Name for the sandbox. */
    name?: string;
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
    /** The target project slug or ID in which the sandbox will be assigned to. */
    projectId: string;
    /** The Vercel region in which to create the sandbox. */
    region: "iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1";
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
    /** The source from which to initialize the sandbox filesystem. */
    source?: {
        /** Create a shallow clone with history truncated to the specified number of commits. */
        depth?: number;
        /** The specific commit SHA, branch name, or tag to checkout after cloning. */
        revision?: string;
        type: "git";
        /** Public source URL without embedded credentials, query strings, or fragments. */
        url: string;
      } | {
        type: "tarball";
        /** Public source URL without embedded credentials, query strings, or fragments. */
        url: string;
      } | {
        /** The unique identifier of the snapshot to restore. */
        snapshotId: string;
        type: "snapshot";
      };
    /** Key-value tags to associate with the sandbox. */
    tags?: Record<string, string>;
    /** Maximum duration in milliseconds that the sandbox can run before being automatically stopped. */
    timeout?: number;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createSandboxesV2(input: CreateSandboxesV2Input): Promise<unknown> {
  return callMCPTool("Vercel", "create_sandboxes_v2", input);
}
