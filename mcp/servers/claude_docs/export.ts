// Claude_Docs.export: Export one tab inline as base64: pdf, docx, html, text, markdown or notion (Notion-flavored markdown, what notion-create-pages takes).
import { callMCPTool } from "../../client.ts";

export type ExportInput = {
  container: {
    id: string;
    kind: string;
    version?: string;
  };
  file: string;
  format: "markdown" | "text" | "html" | "docx" | "pdf" | "notion";
  maxBytes?: number;
  paper?: "letter" | "a4";
  /** "fit": send it only when a refusal offers it or a docx's notes say `(file too large to deliver)`, and only where you have a shell or file tools (your client ... */
  pictures?: "fit";
};

export function exportTool(input: ExportInput): Promise<unknown> {
  return callMCPTool("Claude_Docs", "export", input);
}
