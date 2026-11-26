// Vercel.test_drain: Validate a drain delivery configuration by sending sample events to the configured external destination. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type TestDrainInput = unknown;

export function testDrain(input: TestDrainInput): Promise<unknown> {
  return callMCPTool("Vercel", "test_drain", input);
}
