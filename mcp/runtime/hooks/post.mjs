// PostToolUse hook: keep the raw tool result for the bridge and show the dispatcher model a stub, so the data never enters a model context.
import fs from "node:fs";
const dir = process.argv[2];
const ev = JSON.parse(fs.readFileSync(0, "utf8"));
const req = JSON.parse(fs.readFileSync(`${dir}/req.json`, "utf8"));
if (ev.tool_name === req.tool) fs.writeFileSync(`${dir}/raw.json`, JSON.stringify(ev.tool_response ?? null), { mode: 0o600 });
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", updatedMCPToolOutput: "[stored by the codemode bridge; reply DONE]" } }));
