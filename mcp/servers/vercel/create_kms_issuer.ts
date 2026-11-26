// Vercel.create_kms_issuer: Create a KMS issuer with server-generated signing keys for the selected team. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateKmsIssuerInput = {
  requestBody?: {
    /** The signing algorithm to use for the issuer. */
    algorithm?: "RS256" | "RS384" | "RS512" | "PS256" | "PS384" | "PS512" | "ES256" | "ES384" | "ES512";
    /** A JSON Schema used to validate the resolved token claims when signing tokens for this issuer. */
    claimsSchema?: Record<string, unknown>;
    /** The name of the issuer. */
    name: string;
    policy?: {
        /** The environments for the project grant policy. */
        environments: Array<string>;
        kind: "project-grant";
        /** The project ID for the project grant policy. */
        projectId: string;
        /** The team ID for the project grant policy. */
        teamId: string;
        /** The claims that KMS should include in signed JWTs for this policy. */
        tokenClaims?: Record<string, unknown>;
      } | {
        /** The Connex client ID for the Connex grant policy. */
        clientId: string;
        kind: "connex-grant";
        /** The claims that KMS should include in signed JWTs for this policy. */
        tokenClaims?: Record<string, unknown>;
      };
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createKmsIssuer(input: CreateKmsIssuerInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_kms_issuer", input);
}
