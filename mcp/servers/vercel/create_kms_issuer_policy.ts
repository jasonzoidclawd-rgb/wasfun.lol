// Vercel.create_kms_issuer_policy: Attach a policy to a KMS issuer that grants a project's deployments permission to sign with it. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateKmsIssuerPolicyInput = {
  /** The ID of the issuer. */
  issuerId: string;
  requestBody?: {
    /** The environments for the project grant policy. */
    environments: Array<string>;
    kind: "project-grant";
    /** The project ID for the project grant policy. */
    projectId: string;
    /** The claims that KMS should include in signed JWTs for this policy. */
    tokenClaims?: Record<string, unknown>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createKmsIssuerPolicy(input: CreateKmsIssuerPolicyInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_kms_issuer_policy", input);
}
