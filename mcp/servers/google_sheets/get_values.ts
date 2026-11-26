// Google_Sheets.get_values: Returns a range of values from a spreadsheet.
import { callMCPTool } from "../../client.ts";

export type GetValuesInput = {
  /** Required. */
  range: string;
  /** Required. */
  spreadsheetId: string;
};

export function getValues(input: GetValuesInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "get_values", input);
}
