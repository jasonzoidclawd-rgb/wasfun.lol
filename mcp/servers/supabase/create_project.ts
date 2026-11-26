// Supabase.create_project: Creates a new Supabase project, which can add to the organization's bill. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateProjectInput = {
  /** The name of the project */
  name: string;
  organization_id: string;
  /** The region to create the project in. */
  region: "us-west-1" | "us-east-1" | "us-east-2" | "ca-central-1" | "eu-west-1" | "eu-west-2" | "eu-west-3" | "eu-central-1" | "eu-central-2" | "eu-north-1" | "ap-south-1" | "ap-southeast-1" | "ap-northeast-1" | "ap-northeast-2" | "ap-southeast-2" | "sa-east-1";
};

export function createProject(input: CreateProjectInput): Promise<unknown> {
  return callMCPTool("Supabase", "create_project", input);
}
