// Google_Sheets.append_values: Appends values to a spreadsheet. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AppendValuesInput = {
  /** Required. */
  range: string;
  /** Required. */
  spreadsheetId: string;
  /** Required. */
  values: Array<Array<unknown>>;
};

export function appendValues(input: AppendValuesInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "append_values", input);
}
