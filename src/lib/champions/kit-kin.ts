export type KinCandidate = {
  slug: string;
  kit_tags?: string[];
  tags?: string[];
  rank?: number | null;
};

export type Kin<T extends KinCandidate> = {
  champion: T;
  shared: string[];
  /** Tags the other champion has that this one does not. */
  extra: string[];
};

/**
 * Champions whose kit tags overlap this one's most (Jaccard), so they draw on
 * the same augment pool. Ties go to a shared role, then to the better public
 * rank, then to the slug so the order is stable across builds.
 */
export function kitKin<T extends KinCandidate>(self: KinCandidate, champions: T[], limit = 6): Kin<T>[] {
  const mine = new Set(self.kit_tags ?? []);
  if (mine.size === 0) return [];
  const roles = new Set(self.tags ?? []);
  return champions
    .filter((c) => c.slug !== self.slug)
    .map((champion) => {
      const theirs = new Set(champion.kit_tags ?? []);
      const shared = [...mine].filter((t) => theirs.has(t));
      const union = new Set([...mine, ...theirs]).size;
      return {
        champion,
        shared,
        extra: [...theirs].filter((t) => !mine.has(t)),
        score: union ? shared.length / union : 0,
        roles: (champion.tags ?? []).filter((r) => roles.has(r)).length,
      };
    })
    .filter((k) => k.shared.length >= Math.min(2, mine.size))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.roles - a.roles ||
        (a.champion.rank ?? Infinity) - (b.champion.rank ?? Infinity) ||
        a.champion.slug.localeCompare(b.champion.slug),
    )
    .slice(0, limit)
    .map(({ champion, shared, extra }) => ({ champion, shared, extra }));
}
