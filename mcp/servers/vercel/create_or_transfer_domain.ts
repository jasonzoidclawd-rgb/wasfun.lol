// Vercel.create_or_transfer_domain: Perform one of two fixed domain operations selected by method: add (the default) adds an existing apex domain to the selected Vercel account; move-in accepts... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateOrTransferDomainInput = {
  requestBody: {
    /** Whether the domain has the Vercel CDN enabled or not. */
    cdnEnabled?: boolean;
    /** The domain operation to perform. */
    method?: "add" | "move-in";
    /** The domain name you want to add. */
    name: string;
    /** The move-in token from Move Requested email. */
    token?: string;
    /** Whether to create a DNS zone on Vercel. */
    zone?: boolean;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createOrTransferDomain(input: CreateOrTransferDomainInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_or_transfer_domain", input);
}
