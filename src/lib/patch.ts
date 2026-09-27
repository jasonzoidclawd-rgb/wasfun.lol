/**
 * One patch-version grammar for every statistics path (the Python twin is
 * scripts/patch_version.py). `26.19` is a release, `26.19.1` a hotfix of it:
 * hotfixes sort after their release, and "same patch" means the same release
 * line.
 */
const PATCH_RE = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{1,3}))?$/;

/** [major, minor, hotfix] (hotfix 0 for a release), or null when not a patch. */
export function parsePatch(patch: unknown): [number, number, number] | null {
  if (typeof patch !== "string") return null;
  const m = PATCH_RE.exec(patch);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** Negative, zero or positive, like a sort comparator. Unparseable patches sort first. */
export function comparePatch(a: string, b: string): number {
  const x = parsePatch(a);
  const y = parsePatch(b);
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Same release line: 26.19 and 26.19.1 are; 26.19 and 26.20 are not. False when either is unparseable. */
export function sameRelease(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = parsePatch(a);
  const y = parsePatch(b);
  return !!x && !!y && x[0] === y[0] && x[1] === y[1];
}
