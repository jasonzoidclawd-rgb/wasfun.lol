---
name: gmail-digest
description: Summarize a Gmail search by sender (thread counts, a few subjects, subjects matching a pattern) without loading the threads into the conversation.
---

# gmail-digest

Pages through every result of one Gmail search in code (50 threads a page, up to `maxThreads`,
default 200) and returns only a per-sender summary. Senders and any emails, phones or names in
subjects arrive as placeholders (`[EMAIL_3]`); pass a placeholder back in a query
(`from:[EMAIL_3]`) and the bridge maps it to the real address.

```ts
// mcp/workspace/my-check.ts, run with: mcp/run mcp/workspace/my-check.ts
import { gmailDigest } from "../skills/gmail-digest/index.ts";
const d = await gmailDigest("adsense after:2026/11/18", { flag: /approv|ready|reject|policy|attention/i });
console.log(JSON.stringify(d, null, 1));
```

Cost: one bridge call per page (about $0.003 and 6 s each). Read-only: uses `Gmail.search_threads`.
Gmail search previews hold only the oldest messages of a thread, so `subjects` is each thread's
first subject.
