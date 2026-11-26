// PostToolUseFailure hook: keep the tool's error text for the bridge.
import fs from "node:fs";
const dir = process.argv[2];
const ev = JSON.parse(fs.readFileSync(0, "utf8"));
fs.writeFileSync(`${dir}/error.json`, JSON.stringify(String(ev.error ?? "unknown tool error")), { mode: 0o600 });
