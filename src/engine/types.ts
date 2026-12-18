import type { Delivery } from "./delivery";

export const TIERS = ["ootg", "six", "four", "two", "single"] as const;
export type Tier = (typeof TIERS)[number];

export const RUNS: Record<Tier, number> = {
  ootg: 12,
  six: 6,
  four: 4,
  two: 2,
  single: 1,
};

export const TIER_LABEL: Record<Tier, string> = {
  ootg: "Out of the ground",
  six: "Six",
  four: "Four",
  two: "Two",
  single: "Single",
};

export type AnswerType =
  | "player"
  | "country"
  | "county"
  | "team"
  | "tournament"
  | "position"
  | "ground"
  | "other";

/** Country tags: a day has at most one question about each, two for England (see docs/CONTENT.md). */
const COUNTRY_TAGS = [
  "england",
  "india",
  "australia",
  "new-zealand",
  "south-africa",
  "west-indies",
  "pakistan",
  "sri-lanka",
  "bangladesh",
] as const;

/** Tags the scheduler uses to mix each day (see docs/CONTENT.md). */
export const TAGS = [
  "men",
  "women",
  "test",
  "odi",
  "t20",
  "franchise",
  "domestic",
  "international",
  "general",
  ...COUNTRY_TAGS,
] as const;
export type Tag = (typeof TAGS)[number];
export const COUNTRIES: readonly Tag[] = COUNTRY_TAGS;

export interface Metric {
  label: string;
  rarerWhen: "lower" | "higher";
}

export interface Answer {
  name: string;
  tier: Tier;
  /** Other correct names that only suit this question; the rest go in src/data/spellings.json. */
  aliases?: string[];
  /** Likewise, wrong spellings typo tolerance doesn't catch. */
  misspellings?: string[];
  /** Wikipedia article title, when the name alone doesn't find the right one. */
  wiki?: string;
  /** One value per question metric, in the same order. */
  values?: number[];
  /** Wikipedia page views over the last 12 months (set by `npm run content:rank`). */
  views?: number;
  /** Article `views` came from, when verify has since found a better one; cleared by ranking. */
  viewsFrom?: string;
  /** Mentions across the source pages, used instead of views when answers share an article. */
  mentions?: number;
  /**
   * Share (0–1) of this answer's other questions of the same answer type where it ranks Six or
   * better: a go-to guess. Set by `npm run content:rank`; lowers its rarity.
   */
  guess?: number;
  /** Set by `npm run content:verify`; never by hand. */
  verified?: { wiki: string; date: string; key: string };
  /** Manual tier with a reason, when the computed one is clearly wrong. */
  override?: { tier: Tier; reason: string };
  /** Cricsheet person identifier (or team name), for answers of a question with a `cricsheet` query. */
  cricsheet?: string;
  /**
   * Why a right answer is missing from Cricsheet's data, with a source for its figure (Cricsheet
   * has no Afghanistan matches). Kept by the fill, checked against Wikipedia like any answer.
   */
  missingFromCricsheet?: string;
}

export const CRICSHEET_STATS = [
  "runs",
  "wickets",
  "average",
  "hundreds",
  "fiveWicketHauls",
  "matches",
  "sixes",
  "playerOfMatch",
] as const;
/** Stats of a team or country; `highestTotal` and `biggestWinRuns` take the best match, not a sum. */
export const CRICSHEET_TEAM_STATS = [
  "matches",
  "wins",
  "sixes",
  "highestTotal",
  "biggestWinRuns",
] as const;
export type CricsheetStat =
  | (typeof CRICSHEET_STATS)[number]
  | (typeof CRICSHEET_TEAM_STATS)[number];

/**
 * Players (or, with `by: "team"`, teams) whose stat over the matching Cricsheet matches is at
 * least `min` (see docs/CONTENT.md).
 */
export interface CricsheetQuery {
  /** What the answers are: players (the default), or the sides, for country and team questions. */
  by?: "player" | "team";
  /** Cricsheet match types: Test, ODI, T20, IT20, ODM, MDM. */
  matchTypes: string[];
  gender: "male" | "female";
  teamType?: "international" | "club";
  /** Cricsheet event names, exactly as in the data (e.g. "Indian Premier League"). */
  competitions?: string[];
  /** Only matches where the player's (or team's) side is one of these. */
  teams?: string[];
  /** Only matches against one of these sides. */
  opponents?: string[];
  /** Old team names to count as the current one, e.g. { "Delhi Daredevils": "Delhi Capitals" }. */
  renamed?: Record<string, string>;
  /** First and last match start dates, inclusive (ISO). */
  from?: string;
  to: string;
  stat: CricsheetStat;
  min: number;
  /** For `average`: innings needed to qualify. */
  minInnings?: number;
}

/** What the game needs to play a question; the day files ship only this. */
export type PlayableQuestion = Pick<
  Question,
  "id" | "prompt" | "category" | "answerType" | "answers" | "delivery"
> & {
  /** Real names from elsewhere in the bank that typo tolerance would take for an answer. */
  decoys?: string[];
};

export interface Question {
  id: string;
  prompt: string;
  category: string;
  answerType: AnswerType;
  tags: Tag[];
  /** English Wikipedia pages that list the answers (or describe the competition, with `cricsheet`). */
  sources: string[];
  /** Answers come from Cricsheet ball-by-ball data instead of the source pages' lists. */
  cricsheet?: CricsheetQuery;
  /** Wrong real names a typo of an answer could be, that aren't in the bank (see CONTENT.md). */
  decoys?: string[];
  /** The question asks for a name itself (a former name, say), so shared spellings stay out of it. */
  ownSpellings?: true;
  /** One side's squad for one event, which can't reach the usual number of answers. */
  squad?: true;
  /** Only when the prompt can't be bounded in time (ISO date). */
  asOf?: string;
  /** How general obscurity is measured; "mentions" when answers share one Wikipedia article. */
  popularity?: "views" | "mentions";
  /** Question-specific rarity signals, e.g. caps or number of wins. */
  metrics?: Metric[];
  /** Share of the rarity score from metrics (0–1); defaults to 0.5 with metrics, 0 without. */
  specificWeight?: number;
  /** The writer's judgement of the difficulty factors data can't measure (see docs/CONTENT.md). */
  rating?: Rating;
  /** The ball the player faces, from the difficulty band; sets its time (see docs/CONTENT.md). */
  delivery?: Delivery;
  answers: Answer[];
}

/** 0 makes a question easier, 2 harder. */
export type Factor = 0 | 1 | 2;

export interface Rating {
  /** 0: answers mostly from the last 10 years; 1: a mix, or a long span; 2: mostly before 2000. */
  recency: Factor;
  /** 0: many countries, competitions or kinds of thing to pick from; 1: a few; 2: one narrow pool. */
  breadth: Factor;
  /** 0: one simple condition; 1: two; 2: three or more. */
  conditions: Factor;
}

export interface Schedule {
  /** Local date of puzzle #1, YYYY-MM-DD. */
  launchDate: string;
  /** Each entry is one day's question ids (one over), in ball order. */
  days: string[][];
  /**
   * How overs map to days once days have been added after the schedule looped back. Without
   * segments, over #N plays day N, looping back to day 1 when the days run out.
   */
  segments?: Segment[];
}

/** From over `from`, play day index `start`, then the next days in order, looping over the first `size`. */
export interface Segment {
  from: number;
  start: number;
  size: number;
}

/** One over. */
export const BALLS_PER_INNINGS = 6;
/** A ball's time unless its delivery says otherwise (see delivery.ts). */
export const BALL_MS = 20_000;
export const MIN_ANSWERS = 20;
/** England has only 18 first-class counties, so county questions can't always reach 20. */
export const MIN_COUNTY_ANSWERS = 16;
/** Squads are 14 to 19 players. */
export const MIN_SQUAD_ANSWERS = 14;
