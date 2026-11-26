---
name: code-mode
description: Call MCP tools (Gmail, Drive, Sheets, Supabase, Vercel, Shopify, GitHub, Claude Docs) from sandboxed TypeScript via mcp/ instead of one tool call per step. Use when a task loops over tool calls, reads big tool output, or touches personal data.
---

# Code mode

1. Check `mcp/skills/*/SKILL.md` first; reuse a saved skill when one fits.
2. Find tools with `node mcp/search_tools.ts <words> --detail description`; open only the wrapper
   files it names (`mcp/servers/<server>/<tool>.ts`). Do not load tool definitions upfront.
3. Write the code under `mcp/workspace/`, import wrappers and `mcp/client.ts` helpers
   (`retry`, `poll`, `mapLimit`), filter and aggregate in code, and print only the rows needed.
4. Run it with `mcp/run mcp/workspace/<file>.ts`. Writes need `--allow-write Server.tool`, and only
   when the person asked for that change. Results carry `[EMAIL_n]`/`[PHONE_n]`/`[NAME_n]`
   placeholders; pass them as they are into tool input and the bridge maps them back.
5. When the code works, save it as `mcp/skills/<name>/index.ts` with a `SKILL.md` saying what it
   does and how to call it.

Tools marked "needs approval" in search results are refused by the bridge; call those directly in
the conversation so the app can ask. Supabase is production: SQL through code mode must be
read-only (the bridge lets `execute_sql` through only for a single SELECT/WITH/EXPLAIN).
