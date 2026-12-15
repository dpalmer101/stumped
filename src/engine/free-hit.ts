import { timeLeft } from "./ball";
import { puzzleDate, puzzleNumber } from "./puzzle";
import type { BallMark } from "./stats";

/**
 * Free Hit: Sunday's bonus ball, faced after the over. One guess at a number nobody knows,
 * scored by how close it is. Never part of the innings total (REQUIREMENTS.md §3b).
 */
export interface FreeHitQuestion {
  id: string;
  prompt: string;
  /** What's being counted: "runs", "balls". */
  unit: string;
  answer: number;
}

/** The player's go at one Sunday's question. `guess` is null when time ran out with none typed. */
export interface FreeHitPlay {
  startedAt: number;
  guess?: number | null;
}

export const FREE_HIT_MS = 30_000;
/** The first Sunday with a question; earlier ones had been played without it. */
export const FREE_HIT_FROM = "2026-12-20";
/** Digits a guess can have: far more than any answer, but short enough to fit the box. */
export const MAX_DIGITS = 7;

export interface FreeHitBand {
  mark: BallMark;
  runs: number;
  /** Furthest from the answer that scores this, as a percentage of it. */
  within: number;
}

/** Closest first. */
export const FREE_HIT_BANDS: readonly FreeHitBand[] = [
  { mark: "ootg", runs: 12, within: 5 },
  { mark: "six", runs: 6, within: 10 },
  { mark: "four", runs: 4, within: 20 },
  { mark: "two", runs: 2, within: 40 },
  { mark: "single", runs: 1, within: 80 },
];
const CAUGHT: FreeHitBand = { mark: "out", runs: 0, within: Number.POSITIVE_INFINITY };

/** Which Free Hit question a puzzle has (1 for the first), or null if it has none. */
export function freeHitNumber(puzzle: number, launchDate: string): number | null {
  if (puzzleDate(puzzle, launchDate).getDay() !== 0) return null;
  const [y = 0, m = 1, d = 1] = FREE_HIT_FROM.split("-").map(Number);
  const first = puzzleNumber(new Date(y, m - 1, d), launchDate);
  return puzzle < first ? null : (puzzle - first) / 7 + 1;
}

/** How far off a guess is, as a percentage of the answer. */
export const percentOff = (guess: number, answer: number): number =>
  (Math.abs(guess - answer) * 100) / answer;

export function freeHitBand(guess: number | null, answer: number): FreeHitBand {
  if (guess === null) return CAUGHT;
  const off = percentOff(guess, answer);
  return FREE_HIT_BANDS.find((b) => off <= b.within) ?? CAUGHT;
}

/** A guess so good it gets its own finish: exact, or one away. Worth the same 12 runs. */
export type Bullseye = "exact" | "one";

export function bullseye(guess: number | null, answer: number): Bullseye | null {
  if (guess === null) return null;
  const gap = Math.abs(guess - answer);
  return gap === 0 ? "exact" : gap === 1 ? "one" : null;
}

/** Rounded up, so a guess just outside a band never reads as inside it. */
export function percentText(off: number): string {
  if (off >= 1000) return "Over 999%";
  return `${(Math.ceil(off * 10 - 1e-9) / 10).toFixed(1)}%`;
}

/** The number in what was typed (commas and spaces are fine), or null if there isn't one. */
export function parseGuess(text: string): number | null {
  const digits = text.replace(/\D/g, "").slice(0, MAX_DIGITS);
  return digits ? Number(digits) : null;
}

export const formatNumber = (n: number): string => n.toLocaleString("en-GB");

export const freeHitTimeLeft = (play: FreeHitPlay, now: number): number =>
  timeLeft({ startedAt: play.startedAt, timeMs: FREE_HIT_MS }, now);

export const freeHitDone = (
  play: FreeHitPlay | undefined,
): play is FreeHitPlay & { guess: number | null } => play?.guess !== undefined;

/** The one guess. As with a ball, what's in the box when time runs out is played. */
export function playFreeHit(play: FreeHitPlay, typed: string): FreeHitPlay {
  return freeHitDone(play) ? play : { ...play, guess: parseGuess(typed) };
}

/** Ends the go if its time has run out, playing whatever was `typed`. Safe to call every frame. */
export function tickFreeHit(play: FreeHitPlay, now: number, typed = ""): FreeHitPlay {
  return freeHitDone(play) || freeHitTimeLeft(play, now) > 0 ? play : playFreeHit(play, typed);
}

/** Two tabs' plays of the same Sundays: a finished go always stands, then the earlier start. */
export function mergeFreeHits(
  a: Record<string, FreeHitPlay>,
  b: Record<string, FreeHitPlay>,
): Record<string, FreeHitPlay> {
  const out = { ...a };
  for (const [k, play] of Object.entries(b)) {
    const other = out[k];
    const keep =
      other &&
      (freeHitDone(other) !== freeHitDone(play)
        ? freeHitDone(other)
        : other.startedAt <= play.startedAt);
    if (!keep) out[k] = play;
  }
  return out;
}
