// Supabase.create_notebook: Creates a saved notebook shared with everyone who has access to the Supabase project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateNotebookInput = {
  /** Ordered markdown, database, and log cells. */
  content: {
    cells: Array<{
          text: string;
          type: "markdown";
        } | {
          chart?: {
            cumulative: boolean;
            scale: "linear" | "log";
            show_labels: boolean;
            type: "bar" | "line";
            x_column: string;
            y_series: Array<unknown>;
          };
          database_identifier?: string;
          row_limit: number;
          sql: string;
          title?: string;
          type: "database";
          view?: "table" | "chart";
        } | {
          chart?: {
            cumulative: boolean;
            scale: "linear" | "log";
            show_labels: boolean;
            type: "bar" | "line";
            x_column: string;
            y_series: Array<unknown>;
          };
          sql: string;
          time_range: {
              end: unknown;
              start: unknown;
              type: unknown;
            } | {
              amount: unknown;
              type: unknown;
              unit: unknown;
            };
          title?: string;
          type: "log";
          view?: "table" | "chart";
        }>;
  };
  /** What the notebook is for. */
  description?: string;
  /** A short, descriptive name for the notebook. */
  name: string;
  project_id: string;
};

export function createNotebook(input: CreateNotebookInput): Promise<unknown> {
  return callMCPTool("Supabase", "create_notebook", input);
}
