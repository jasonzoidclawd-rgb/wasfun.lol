# Code mode for MCP tools

Code calls MCP tools through typed wrappers instead of the conversation calling them one by one
(Anthropic, "Code execution with MCP", 2025-11-04). Only what the code prints reaches the model.

```
mcp/
├── run                  # mcp/run [--allow-write Server.tool] <file.ts|->  runs code in the sandbox
├── search_tools.ts      # node mcp/search_tools.ts gmail search --detail description
├── client.ts            # callMCPTool, retry, poll, mapLimit (what sandboxed code imports)
├── policy.json          # owner's allow list for tools the connector settings mark "ask"
├── servers/<server>/<tool>.ts   # one typed wrapper per tool, one-line description on line 1
├── servers/catalog.json         # what search_tools reads; no definitions load upfront
├── skills/<name>/SKILL.md       # saved working code; check here before writing new code
├── workspace/                   # scratch for sandboxed code (gitignored)
└── runtime/             # host side: bridge, dispatcher + hooks, PII vault, sandboxes, generator
```

## How a call travels

1. Sandboxed code calls `searchThreads({...})`, which sends `{server, tool, input}` to the bridge
   over a Unix socket. The sandbox has no network and sees only this folder.
2. The bridge (outside the sandbox) refuses tools the connector settings block or mark "ask"
   (unless listed in `policy.json`), and tools that change data unless the run passed
   `--allow-write Server.tool`. It swaps placeholders like `[EMAIL_1]` back into the input.
3. It starts a headless Claude Code (`claude -p`, Haiku) that holds the connector sign-ins. A
   PreToolUse hook replaces the model's input with the exact input; a PostToolUse hook saves the
   raw result and shows the model only a stub, so the data never enters a model context.
4. The bridge replaces emails, phone numbers and person names with placeholders, keeps the map in
   `~/.wasfun-codemode/pii-vault.json` (mode 600, outside the sandbox and the repo), and returns
   the result to the code. Each call's time, cost and size go to `~/.wasfun-codemode/calls.jsonl`.

## Limits

- Each call costs one short Haiku turn (about $0.003 and 6 s, measured on Gmail list_labels in a
  cloud session), so batch work in code rather than calling in a tight loop.
- Names are caught in mail headers and in person fields (`displayName`, `name` beside an email);
  a name in free text is not caught.
- The tool definitions were copied out by a model (`runtime/dump_tool_defs.ts`); wrapper types are
  a convenience, the server still validates every input.
- Cloud sessions reach the connectors through the session's MCP config; on a Mac signed in to
  claude.ai the names are `mcp__claude_ai_<Server>__<tool>` (override with `CODEMODE_TOOL_PREFIX`).

## Regenerate

```bash
node mcp/runtime/dump_tool_defs.ts plan.json defs.json   # plan lists the tools per chunk
node mcp/runtime/generate.ts defs.json policy-map.json
```
