import { type FreeHitQuestion, freeHitNumber } from "../engine/free-hit";
import { factsLookup, type QuestionFacts } from "../engine/insights";
import { dayIndex } from "../engine/puzzle";
import type { PlayableQuestion, Schedule } from "../engine/types";
import scheduleJson from "./schedule.json";

// Only the schedule (ids per day) is bundled. Each day's questions are a separate file built by
// tools/build-days.ts, so the bundle doesn't grow as days are added.
export const schedule: Schedule = scheduleJson;

export interface DayFile {
  questions: PlayableQuestion[];
}

export const dayFileName = (index: number) => `days/${index + 1}.json`;

export async function loadDay(puzzle: number): Promise<PlayableQuestion[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}${dayFileName(dayIndex(puzzle, schedule))}`);
  if (!res.ok) throw new Error(`Couldn't load today's questions (${res.status})`);
  return ((await res.json()) as DayFile).questions;
}

/** Every scheduled day's questions, cut down to what the stats page needs, in schedule order. */
export interface FactsFile {
  days: QuestionFacts[][];
}

export const factsFileName = "days/facts.json";

/** The stats page's view of each puzzle's questions; null for any it can't place. */
export async function loadFacts(): Promise<(puzzle: number) => QuestionFacts[] | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}${factsFileName}`);
  if (!res.ok) throw new Error(`Couldn't load question facts (${res.status})`);
  return factsLookup(((await res.json()) as FactsFile).days, schedule);
}

export const freeHitFileName = (number: number) => `days/free-hit-${number}.json`;

/** Dev server only: `?freehit` (or `?freehit=12` for the twelfth question) has one on any day. */
export function forcedFreeHit(): number | null {
  if (!import.meta.env.DEV) return null;
  const n = new URLSearchParams(location.search).get("freehit");
  return n === null ? null : Number(n) || 1;
}

/** Long enough for a slow phone connection: someone going back to a Free Hit waits this long. */
const FREE_HIT_WAIT_MS = 4000;

/**
 * Sunday's Free Hit question, or null: not a Sunday, the list has run out, or it wouldn't load.
 * It's a bonus, so a failure never holds up the over.
 */
export async function loadFreeHit(puzzle: number): Promise<FreeHitQuestion | null> {
  const number = forcedFreeHit() ?? freeHitNumber(puzzle, schedule.launchDate);
  return number === null ? null : loadFreeHitNumber(number);
}

export async function loadFreeHitNumber(number: number): Promise<FreeHitQuestion | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${freeHitFileName(number)}`, {
      signal: AbortSignal.timeout(FREE_HIT_WAIT_MS),
    });
    return res.ok ? ((await res.json()) as FreeHitQuestion) : null;
  } catch {
    return null;
  }
}
