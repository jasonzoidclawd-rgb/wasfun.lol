// Vercel.get_order: Get information about a domain order by its ID [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetOrderInput = {
  /** A valid order ID */
  orderId: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getOrder(input: GetOrderInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_order", input);
}
