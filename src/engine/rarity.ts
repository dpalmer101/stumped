import { type Answer, type Question, TIERS, type Tier } from "./types";

/** Rank-based percentile in [0, 1]; ties share their average rank. */
export function percentiles(values: number[]): number[] {
  if (values.length <= 1) return values.map(() => 0.5);
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(values.length).fill(0);
  let start = 0;
  while (start < order.length) {
    let end = start;
    while (end + 1 < order.length && order[end + 1]?.v === order[start]?.v) end++;
    const rank = (start + end) / 2 / (values.length - 1);
    for (let k = start; k <= end; k++) out[order[k]?.i ?? 0] = rank;
    start = end + 1;
  }
  return out;
}

export interface RarityRow {
  name: string;
  general: number;
  specific: number | null;
  guess: number;
  score: number;
}

/** How far a stored `guess` of 1 lowers an answer's rarity score. */
export const GUESS_WEIGHT = 0.5;

/** 0 = most common answer, 1 = rarest. Needs `views` on every answer. */
export function rarityScores(q: Question): RarityRow[] {
  const general = percentiles(q.answers.map(popularity(q))).map((p) => 1 - p);
  const metrics = q.metrics ?? [];
  const perMetric = metrics.map((m, i) => {
    const p = percentiles(q.answers.map((a) => a.values?.[i] ?? 0));
    return m.rarerWhen === "higher" ? p : p.map((x) => 1 - x);
  });
  const w = metrics.length ? (q.specificWeight ?? 0.5) : 0;
  return q.answers.map((a, i) => {
    const specific = perMetric.length
      ? perMetric.reduce((sum, p) => sum + (p[i] ?? 0), 0) / perMetric.length
      : null;
    const g = general[i] ?? 0;
    const guess = a.guess ?? 0;
    const score = (1 - w) * g + w * (specific ?? 0) - GUESS_WEIGHT * guess;
    return { name: a.name, general: g, specific, guess, score };
  });
}

/** Fewest other questions an answer must be in before its record there counts against it. */
export const GUESS_MIN_OTHERS = 3;

// By name, not article: a go-to guess is what players type, and men's and women's sides share it.
const guessKey = (q: Question, a: Answer) => `${q.answerType}:${a.name}`;

/** For each answer type and name, the bank questions it answers and whether it ranks Six or better. */
export type GuessStats = Map<string, { id: string; high: boolean }[]>;

/**
 * Players are left out: with thousands to pick from, being rare in overlapping squad and records
 * questions doesn't make one a safe guess the way a county out of 18 is.
 */
export const guessable = (q: Question) => q.answerType !== "player";

const HIGH: ReadonlySet<Tier> = new Set(["ootg", "six"]);

/** Ranks each measured bank question on rarity before guesses, so no guess feeds another. */
export function guessStats(bank: Question[]): GuessStats {
  const stats: GuessStats = new Map();
  for (const q of bank) {
    if (!guessable(q) || !measured(q)) continue;
    const rows = rarityScores({ ...q, answers: q.answers.map(({ guess: _, ...a }) => a) });
    const top = new Set(
      rows
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
        .slice(0, 1 + tierCounts(rows.length).six)
        .map((r) => r.name),
    );
    for (const a of q.answers) {
      const key = guessKey(q, a);
      // A hand-set tier is the verdict players see, so it decides instead of the ranking.
      const high = a.override ? HIGH.has(a.override.tier) : top.has(a.name);
      stats.set(key, [...(stats.get(key) ?? []), { id: q.id, high }]);
    }
  }
  return stats;
}

/**
 * Each answer's `guess` for `q`: of the other bank questions with the same answer type that it
 * answers, the share where it ranks Six or better. An answer that is rare everywhere, like the
 * least-viewed county, would otherwise be a safe guess for big runs.
 */
export function guesses(q: Question, stats: GuessStats): Map<string, number> {
  return new Map(
    q.answers.map((a) => {
      const others = (stats.get(guessKey(q, a)) ?? []).filter((o) => o.id !== q.id);
      const share =
        others.length >= GUESS_MIN_OTHERS ? others.filter((o) => o.high).length / others.length : 0;
      return [a.name, Math.round(share * 100) / 100];
    }),
  );
}

/** Every answer has the figure its question ranks general obscurity by. */
export const measured = (q: Question) =>
  q.answers.every((a) => typeof (q.popularity === "mentions" ? a.mentions : a.views) === "number");

/** How well known an answer is in its own right: page views, or source mentions for shared articles. */
export const popularity = (q: Question) => (a: Answer) =>
  Math.log10(1 + ((q.popularity === "mentions" ? a.mentions : a.views) ?? 0));

export function tierCounts(n: number): Record<Tier, number> {
  const six = Math.max(2, Math.round(n * 0.18));
  const four = Math.max(2, Math.round(n * 0.25));
  const two = Math.max(2, Math.round(n * 0.27));
  return { ootg: 1, six, four, two, single: n - 1 - six - four - two };
}

/** Computed tier for each answer name. Overridden answers keep their tier and give up their slot. */
export function computeTiers(q: Question): Map<string, Tier> {
  const overridden = new Map(
    q.answers.filter((a) => a.override).map((a) => [a.name, a.override?.tier as Tier]),
  );
  const rows = rarityScores(q)
    .filter((r) => !overridden.has(r.name))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const counts = tierCounts(q.answers.length);
  for (const tier of overridden.values()) counts[tier] = Math.max(0, counts[tier] - 1);
  const tiers = new Map<string, Tier>(overridden);
  let i = 0;
  for (const tier of TIERS) {
    for (let k = 0; k < counts[tier]; k++) {
      const row = rows[i++];
      if (row) tiers.set(row.name, tier);
    }
  }
  // Any rows left over (more overrides than a tier could absorb) count as singles.
  for (; i < rows.length; i++) tiers.set(rows[i]?.name ?? "", "single");
  return tiers;
}

/** Higher = harder: how little-known the question's best-known answers are. */
export function difficulty(q: Question): number {
  const known = q.answers.map(popularity(q)).sort((a, b) => b - a);
  return -(known[4] ?? known[known.length - 1] ?? 0);
}
