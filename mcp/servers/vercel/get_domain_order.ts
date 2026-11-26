// Vercel.get_domain_order: Get the status of a domain purchase order returned by buy_domain, to confirm whether the registration completed. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainOrderInput = {
  /** The orderId returned by buy_domain. */
  orderId: string;
  /** The ID or slug of the team that owns the resource. */
  teamId?: string;
};

export function getDomainOrder(input: GetDomainOrderInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_order", input);
}
