import { deliveryMs } from "./delivery";
import { bullseye, type FreeHitQuestion, percentOff } from "./free-hit";
import { dayIndex, puzzleDate } from "./puzzle";
import type { BallMark, History, InningsRecord } from "./stats";
import {
  type AnswerType,
  BALL_MS,
  BALLS_PER_INNINGS,
  COUNTRIES,
  type Question,
  RUNS,
  type Schedule,
  type Tag,
} from "./types";

/**
 * The stats page (REQUIREMENTS.md §10b). History keeps only each ball's outcome, but a puzzle's
 * questions never change once its day has started, so ball i of a day is that day's question i.
 */

/** What the stats page needs of a question; published in days/facts.json. */
export interface QuestionFacts {
  answerType: AnswerType;
  /** Days from before deliveries have none. */
  delivery?: string;
  tags: Tag[];
}

/** Overs before this were played on the day with every ball at 20 seconds; archive replays weren't. */
export const DELIVERIES_FROM = 3;

export const toFacts = (q: Question): QuestionFacts => ({
  answerType: q.answerType,
  ...(q.delivery ? { delivery: q.delivery } : {}),
  tags: q.tags,
});

/** Finds a puzzle's questions in the facts file, which is in schedule order like the day files. */
export const factsLookup =
  (days: readonly QuestionFacts[][], schedule: Schedule) =>
  (puzzle: number): QuestionFacts[] | null =>
    days[dayIndex(puzzle, schedule)] ?? null;

/** Fewer balls than this and a strength isn't scored. */
export const MIN_BALLS = 8;

export interface Tally {
  balls: number;
  hits: number;
  runs: number;
}

export interface Strength extends Tally {
  label: string;
  /** Runs a ball. */
  rate: number;
  /** Has at least MIN_BALLS. */
  enough: boolean;
}

export interface StrengthGroup {
  title: string;
  rows: Strength[];
}

export interface Best {
  value: number;
  puzzle: number;
}

export interface Insights {
  balls: Tally & { sixOrBetter: number };
  /** Up to 14 latest innings, oldest first. */
  form: { puzzle: number; runs: number }[];
  /** Average of the latest 7 innings, null with fewer than 7. */
  recentAverage: number | null;
  sweetSpot: Strength | null;
  nemesis: Strength | null;
  groups: StrengthGroup[];
  /** One per ball of the over. */
  byBall: { rate: number; outs: number; balls: number }[];
  wicketsPerInnings: number;
  noWickets: number;
  /** Most balls in a row without a wicket, across innings in puzzle order. */
  longestStand: number;
  /** Average score by weekday, Monday first; null where none were played. */
  byWeekday: (number | null)[];
  onTheDay: { played: number; average: number };
  archive: { played: number; average: number };
  bests: {
    score: Best | null;
    outOfTheGround: Best | null;
    boundaries: Best | null;
  };
}

export const FORMATS: [Tag, string][] = [
  ["t20", "T20"],
  ["odi", "ODI"],
  ["test", "Test"],
];
export const LEVELS: [Tag, string][] = [
  ["international", "International"],
  ["franchise", "Franchise"],
  ["domestic", "Domestic"],
];
export const GENDERS: [Tag, string][] = [
  ["men", "Men's"],
  ["women", "Women's"],
];
/** Answer types with a label, and a plural for pairing with a format ("Test grounds"). */
export const ANSWER_TYPES: [AnswerType, string, string][] = [
  ["player", "Player", "players"],
  ["country", "Country", "countries"],
  ["team", "Team", "teams"],
  ["county", "County", "counties"],
  ["ground", "Ground", "grounds"],
  ["tournament", "Tournament", "tournaments"],
];
export const COUNTRY_LABEL: Partial<Record<Tag, string>> = {
  england: "England",
  india: "India",
  australia: "Australia",
  "new-zealand": "New Zealand",
  "south-africa": "South Africa",
  "west-indies": "West Indies",
  pakistan: "Pakistan",
  "sri-lanka": "Sri Lanka",
  bangladesh: "Bangladesh",
};
const BOUNDARIES: readonly BallMark[] = ["four", "six", "ootg"];
const SPEEDS = ["Fast", "Regular", "Slow"];

/** Deliveries by how long they give: the 20-second names are only flavour. */
const speed = (delivery?: string) => {
  const ms = deliveryMs(delivery);
  return ms < BALL_MS ? "Fast" : ms > BALL_MS ? "Slow" : "Regular";
};

/** The delivery a ball was really bowled with: none on the day before deliveries existed. */
export const bowled = (puzzle: number, r: InningsRecord, q: QuestionFacts) =>
  puzzle < DELIVERIES_FROM && !r.archive ? undefined : q.delivery;

export const ballSpeed = (delivery?: string) => speed(delivery);

const runsOf = (m: BallMark) => (m === "out" ? 0 : RUNS[m]);
const empty = (): Tally => ({ balls: 0, hits: 0, runs: 0 });
const add = (t: Tally, m: BallMark) => {
  t.balls += 1;
  if (m !== "out") t.hits += 1;
  t.runs += runsOf(m);
};
const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function strength(label: string, t: Tally): Strength {
  return { label, ...t, rate: t.balls ? t.runs / t.balls : 0, enough: t.balls >= MIN_BALLS };
}

/** Best first; rows too short to score go last, in their given order. */
const ranked = (rows: Strength[]) =>
  [...rows].sort((a, b) => Number(b.enough) - Number(a.enough) || (a.enough ? b.rate - a.rate : 0));

/** Strongest first. Only scored rows can win; ties go to the one with more balls. */
const byRate = (a: Strength, b: Strength) => b.rate - a.rate || b.balls - a.balls;

function bestOf(rows: [number, number][]): Best | null {
  let best: Best | null = null;
  for (const [puzzle, value] of rows)
    if (value > 0 && (!best || value > best.value)) best = { value, puzzle };
  return best;
}

/**
 * `facts(puzzle)` gives that puzzle's questions in ball order, or null if unknown (an old
 * schedule, a failed load): its balls still count everywhere but the strengths.
 */
export function computeInsights(
  history: History,
  facts: (puzzle: number) => readonly QuestionFacts[] | null,
  launchDate: string,
): Insights {
  const puzzles = Object.keys(history)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);
  const records = puzzles.map((p) => [p, history[p] as InningsRecord] as const);

  const balls = { ...empty(), sixOrBetter: 0 };
  const byBall = Array.from({ length: BALLS_PER_INNINGS }, () => ({ ...empty(), outs: 0 }));
  const groups = new Map<string, Map<string, Tally>>();
  const combos = new Map<string, Tally>();
  const tally = (group: string, label: string, m: BallMark) => {
    const g = groups.get(group) ?? new Map<string, Tally>();
    groups.set(group, g);
    const t = g.get(label) ?? empty();
    g.set(label, t);
    add(t, m);
  };
  let stand = 0;
  let longestStand = 0;

  for (const [p, r] of records) {
    const qs = facts(p);
    r.balls.forEach((m, i) => {
      add(balls, m);
      if (m === "six" || m === "ootg") balls.sixOrBetter += 1;
      const slot = byBall[i];
      if (slot) {
        add(slot, m);
        if (m === "out") slot.outs += 1;
      }
      stand = m === "out" ? 0 : stand + 1;
      longestStand = Math.max(longestStand, stand);

      const q = qs?.[i];
      if (!q) return;
      const formats = FORMATS.filter(([t]) => q.tags.includes(t));
      const countries = COUNTRIES.filter((t) => q.tags.includes(t));
      for (const [, l] of formats) tally("Format", l, m);
      for (const [t, l] of LEVELS) if (q.tags.includes(t)) tally("Level", l, m);
      for (const [t, l] of GENDERS) if (q.tags.includes(t)) tally("Men's and women's", l, m);
      const type = ANSWER_TYPES.find(([t]) => t === q.answerType);
      if (type) tally("Answer type", type[1], m);
      for (const c of countries) tally("Country", COUNTRY_LABEL[c] ?? c, m);
      tally("Delivery", speed(bowled(p, r, q)), m);
      for (const [, f] of formats) {
        for (const c of countries) addCombo(`${f} ${COUNTRY_LABEL[c] ?? c}`, m);
        // "T20 players" says nothing: nearly every question has player answers.
        if (type && q.answerType !== "player") addCombo(`${f} ${type[2]}`, m);
      }
    });
  }
  function addCombo(label: string, m: BallMark) {
    const t = combos.get(label) ?? empty();
    combos.set(label, t);
    add(t, m);
  }

  const group = (title: string, order?: string[]): StrengthGroup => {
    const rows = [...(groups.get(title) ?? new Map<string, Tally>())].map(([l, t]) =>
      strength(l, t),
    );
    if (order) rows.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    return { title, rows: ranked(rows) };
  };

  const scored = [...combos].map(([l, t]) => strength(l, t)).filter((s) => s.enough);
  scored.sort(byRate);
  const sweetSpot = scored[0] ?? null;
  const nemesis = scored.length > 1 ? (scored.at(-1) ?? null) : null;

  const runs = records.map(([p, r]) => ({ puzzle: p, runs: r.runs }));
  const recent = runs.slice(-7);
  const weekday: number[][] = Array.from({ length: 7 }, () => []);
  for (const [p, r] of records) {
    // getDay() counts from Sunday; the page starts the week on Monday.
    weekday[(puzzleDate(p, launchDate).getDay() + 6) % 7]?.push(r.runs);
  }
  const live = records.filter(([, r]) => !r.archive).map(([, r]) => r.runs);
  const archived = records.filter(([, r]) => r.archive).map(([, r]) => r.runs);
  const wickets = records.reduce((n, [, r]) => n + r.wickets, 0);

  return {
    balls,
    form: runs.slice(-14),
    recentAverage: recent.length === 7 ? average(recent.map((r) => r.runs)) : null,
    sweetSpot,
    nemesis: nemesis && sweetSpot && nemesis.rate < sweetSpot.rate ? nemesis : null,
    groups: [
      group(
        "Format",
        FORMATS.map(([, l]) => l),
      ),
      group("Level"),
      group("Men's and women's"),
      group("Answer type"),
      group("Country"),
      group("Delivery", SPEEDS),
    ].filter((g) => g.rows.length > 0),
    byBall: byBall.map((t) => ({
      rate: t.balls ? t.runs / t.balls : 0,
      outs: t.outs,
      balls: t.balls,
    })),
    wicketsPerInnings: records.length ? wickets / records.length : 0,
    noWickets: records.filter(([, r]) => r.wickets === 0).length,
    longestStand,
    byWeekday: weekday.map((xs) => (xs.length ? average(xs) : null)),
    onTheDay: { played: live.length, average: average(live) },
    archive: { played: archived.length, average: average(archived) },
    bests: {
      score: bestOf(records.map(([p, r]) => [p, r.runs])),
      outOfTheGround: bestOf(
        records.map(([p, r]) => [p, r.balls.filter((m) => m === "ootg").length]),
      ),
      boundaries: bestOf(
        records.map(([p, r]) => [p, r.balls.filter((m) => BOUNDARIES.includes(m)).length]),
      ),
    },
  };
}

export interface FreeHitGo {
  question: FreeHitQuestion;
  /** Null when time ran out with no guess. */
  guess: number | null;
}

export interface FreeHitInsights {
  played: number;
  /** Over the goes with a guess; null if there were none. */
  averageOff: number | null;
  closest: { off: number; question: FreeHitQuestion } | null;
  bullseyes: number;
  /** Average % off by unit ("runs", "balls"), closest first. */
  byUnit: { unit: string; off: number }[];
}

export function freeHitInsights(goes: readonly FreeHitGo[]): FreeHitInsights {
  const guessed = goes.flatMap((g) =>
    g.guess === null ? [] : [{ off: percentOff(g.guess, g.question.answer), question: g.question }],
  );
  const units = new Map<string, number[]>();
  for (const g of guessed)
    units.set(g.question.unit, [...(units.get(g.question.unit) ?? []), g.off]);
  const closest = guessed.reduce<FreeHitInsights["closest"]>(
    (best, g) => (!best || g.off < best.off ? g : best),
    null,
  );
  return {
    played: goes.length,
    averageOff: guessed.length ? average(guessed.map((g) => g.off)) : null,
    closest,
    bullseyes: goes.filter((g) => bullseye(g.guess, g.question.answer)).length,
    byUnit: [...units]
      .map(([unit, offs]) => ({ unit, off: average(offs) }))
      .sort((a, b) => a.off - b.off),
  };
}
