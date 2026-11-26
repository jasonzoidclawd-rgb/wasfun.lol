// Google_Sheets.update_formulas: Sets formulas in a range of a spreadsheet. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateFormulasInput = {
  /** Required. */
  formulas: Array<Array<unknown>>;
  /** Required. */
  range: string;
  /** Required. */
  spreadsheetId: string;
};

export function updateFormulas(input: UpdateFormulasInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "update_formulas", input);
}
