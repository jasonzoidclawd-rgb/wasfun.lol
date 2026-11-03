/**
 * The small Markdown subset guides are written in, parsed to blocks the page
 * renders itself (no Markdown library, no raw HTML: every link and entity goes
 * through the site's own components).
 *
 * Blocks, separated by blank lines:
 *   ## Heading / ### Heading   (entities allowed; they render as names)
 *   - item                    (unordered list; one line per item)
 *   1. item                   (ordered list)
 *   | a | b |                 (table: header row, a |---| row, body rows)
 *   > text                    (note box)
 *   {{embed:arg:arg}}         (alone on a line: a live data block)
 *   anything else             (paragraph; lines join with a space)
 *
 * Inline: **bold**, [text](/path or https://…), {{augment:slug}},
 * {{champion:slug}}.
 */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "augment"; slug: string }
  | { kind: "champion"; slug: string };

export type Block =
  | { kind: "heading"; level: 2 | 3; content: Inline[]; id: string }
  | { kind: "paragraph"; content: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "table"; header: Inline[][]; rows: Inline[][][] }
  | { kind: "note"; content: Inline[] }
  | { kind: "embed"; name: string; args: string[] };

const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|\{\{(?:augment|champion):[a-z0-9-]+\}\})/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const at = match.index ?? 0;
    if (at > last) out.push({ kind: "text", text: text.slice(last, at) });
    if (token.startsWith("**")) {
      out.push({ kind: "strong", text: token.slice(2, -2) });
    } else if (token.startsWith("[")) {
      const close = token.indexOf("](");
      out.push({ kind: "link", text: token.slice(1, close), href: token.slice(close + 2, -1) });
    } else {
      const [kind, slug] = token.slice(2, -2).split(":");
      out.push(kind === "augment" ? { kind: "augment", slug } : { kind: "champion", slug });
    }
    last = at + token.length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/** "Why it works" → "why-it-works"; non-Latin headings keep their letters. */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/\{\{[a-z]+:([a-z0-9-]+)\}\}/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

export function parseGuideBody(source: string): Block[] {
  const blocks: Block[] = [];
  const chunks = source
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  for (const chunk of chunks) {
    const lines = chunk.split("\n").map((line) => line.trim());
    const first = lines[0];
    const heading = /^(#{2,3})\s+(.+)$/.exec(first);
    if (heading && lines.length === 1) {
      blocks.push({ kind: "heading", level: heading[1].length as 2 | 3, content: parseInline(heading[2]), id: headingId(heading[2]) });
    } else if (/^\{\{[a-z-]+(:[A-Za-z0-9_-]+)*\}\}$/.test(first) && lines.length === 1 && !/^\{\{(augment|champion):/.test(first)) {
      // an entity shortcode alone on a line is still text, not a live block
      const [name, ...args] = first.slice(2, -2).split(":");
      blocks.push({ kind: "embed", name, args });
    } else if (lines.every((line) => line.startsWith("- "))) {
      blocks.push({ kind: "list", ordered: false, items: lines.map((line) => parseInline(line.slice(2))) });
    } else if (lines.every((line) => /^\d+\.\s/.test(line))) {
      blocks.push({ kind: "list", ordered: true, items: lines.map((line) => parseInline(line.replace(/^\d+\.\s+/, ""))) });
    } else if (lines.length >= 2 && lines.every((line) => line.startsWith("|")) && /^\|[\s|:-]+\|$/.test(lines[1])) {
      blocks.push({
        kind: "table",
        header: cells(first).map(parseInline),
        rows: lines.slice(2).map((line) => cells(line).map(parseInline)),
      });
    } else if (lines.every((line) => line.startsWith(">"))) {
      blocks.push({ kind: "note", content: parseInline(lines.map((line) => line.replace(/^>\s?/, "")).join(" ")) });
    } else {
      blocks.push({ kind: "paragraph", content: parseInline(lines.join(" ")) });
    }
  }
  return blocks;
}

/** Every entity a body names, inline or in a table, for "related guides" on entity pages. */
export function mentionedEntities(blocks: readonly Block[]): { augments: Set<string>; champions: Set<string> } {
  const augments = new Set<string>();
  const champions = new Set<string>();
  const visit = (content: readonly Inline[]) => {
    for (const part of content) {
      if (part.kind === "augment") augments.add(part.slug);
      if (part.kind === "champion") champions.add(part.slug);
    }
  };
  for (const block of blocks) {
    if (block.kind === "heading" || block.kind === "paragraph" || block.kind === "note") visit(block.content);
    if (block.kind === "list") block.items.forEach(visit);
    if (block.kind === "table") [block.header, ...block.rows].forEach((row) => row.forEach(visit));
  }
  return { augments, champions };
}
