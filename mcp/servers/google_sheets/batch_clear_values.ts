// Google_Sheets.batch_clear_values: Clears one or more ranges of values from a spreadsheet. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type BatchClearValuesInput = {
  /** Required. */
  ranges: Array<string>;
  /** Required. */
  spreadsheetId: string;
};

export function batchClearValues(input: BatchClearValuesInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "batch_clear_values", input);
}
