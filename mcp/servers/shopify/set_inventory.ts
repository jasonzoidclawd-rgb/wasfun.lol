// Shopify.set-inventory: Set the available inventory quantity for a specific inventory item at a given location. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SetInventoryInput = {
  /** The current available quantity from your graphql_query read. */
  compareQuantity: number;
  /** The inventory item GID (e.g. */
  inventoryItemId: string;
  /** The location GID (e.g. */
  locationId: string;
  /** The new quantity to set as available */
  quantity: number;
  /** Why the inventory is being changed. */
  reason?: "correction" | "cycle_count_available" | "damaged" | "movement_created" | "movement_updated" | "movement_received" | "movement_canceled" | "other" | "promotion" | "quality_control" | "received" | "reservation_created" | "reservation_deleted" | "reservation_updated" | "restock" | "safety_stock" | "shrinkage";
};

export function setInventory(input: SetInventoryInput): Promise<unknown> {
  return callMCPTool("Shopify", "set-inventory", input);
}
