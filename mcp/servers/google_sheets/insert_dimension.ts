// Google_Sheets.insert_dimension: Inserts rows or columns in a sheet at a particular index. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type InsertDimensionInput = {
  /** Required. */
  dimension: "DIMENSION_UNSPECIFIED" | "COLUMNS" | "ROWS";
  /** Required. */
  endIndex: number;
  /** Whether dimension properties should be extended from the dimensions before or after the newly inserted dimensions. */
  inheritFromBefore?: boolean;
  /** Required. */
  sheetId: number;
  /** Required. */
  spreadsheetId: string;
  /** Required. */
  startIndex: number;
};

export function insertDimension(input: InsertDimensionInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "insert_dimension", input);
}
