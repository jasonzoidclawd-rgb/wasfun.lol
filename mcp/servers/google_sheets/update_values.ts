// Google_Sheets.update_values: Sets values in a range of a spreadsheet. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateValuesInput = {
  /** Required. */
  range: string;
  /** Required. */
  spreadsheetId: string;
  /** Required. */
  values: Array<Array<unknown>>;
};

export function updateValues(input: UpdateValuesInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "update_values", input);
}
