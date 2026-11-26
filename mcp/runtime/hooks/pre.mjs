// PreToolUse hook for the dispatcher: allow only the requested tool and replace whatever input the model wrote with the exact input from the code.
import fs from "node:fs";
const dir = process.argv[2];
const ev = JSON.parse(fs.readFileSync(0, "utf8"));
const req = JSON.parse(fs.readFileSync(`${dir}/req.json`, "utf8"));
const out = ev.tool_name === req.tool
  ? { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "codemode bridge", updatedInput: req.input }
  : { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `codemode bridge allows only ${req.tool}` };
process.stdout.write(JSON.stringify({ hookSpecificOutput: out }));
