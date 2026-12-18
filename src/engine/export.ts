import { freeHitBand, percentOff } from "./free-hit";
import {
  ANSWER_TYPES,
  ballSpeed,
  bowled,
  COUNTRY_LABEL,
  FORMATS,
  type FreeHitGo,
  GENDERS,
  LEVELS,
  type QuestionFacts,
} from "./insights";
import { puzzleDate } from "./puzzle";
import type { BallMark, History, InningsRecord } from "./stats";
import { COUNTRIES, RUNS } from "./types";

/** Every ball played, one row each, for the player to take away (REQUIREMENTS.md §10b). */

const OUTCOME: Record<BallMark, string> = {
  ootg: "Out of the ground",
  six: "Six",
  four: "Four",
  two: "Two",
  single: "Single",
  out: "Out",
};

const HEADER = [
  "date",
  "over",
  "played",
  "ball",
  "outcome",
  "runs",
  "answer type",
  "delivery",
  "speed",
  "format",
  "level",
  "men's or women's",
  "country",
  "guess",
  "answer",
  "unit",
  "% off",
];

/** Quotes only where needed, and defuses a leading = + - @ so spreadsheets don't run it. */
const cell = (v: string | number) => {
  const s = String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** A local date as YYYY-MM-DD. */
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const labels = (tags: readonly string[], table: readonly (readonly [string, string])[]) =>
  table
    .filter(([t]) => tags.includes(t))
    .map(([, l]) => l)
    .join("; ");

export interface FreeHitRow extends FreeHitGo {
  puzzle: number;
}

/**
 * `facts` as for computeInsights: an over whose questions are unknown still has a row per ball,
 * with the question columns empty.
 */
export function historyCsv(
  history: History,
  facts: (puzzle: number) => readonly QuestionFacts[] | null,
  freeHits: readonly FreeHitRow[],
  launchDate: string,
): string {
  const rows: (string | number)[][] = [];
  const date = (p: number) => isoDate(puzzleDate(p, launchDate));
  const puzzles = Object.keys(history)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);
  const byPuzzle = new Map<number, (string | number)[][]>();
  for (const p of puzzles) {
    const r = history[p] as InningsRecord;
    const qs = facts(p);
    byPuzzle.set(
      p,
      r.balls.map((m, i) => {
        const q = qs?.[i];
        const delivery = q ? bowled(p, r, q) : undefined;
        return [
          date(p),
          p,
          r.archive ? "Archive" : "On the day",
          i + 1,
          OUTCOME[m],
          m === "out" ? 0 : RUNS[m],
          q ? (ANSWER_TYPES.find(([t]) => t === q.answerType)?.[1] ?? q.answerType) : "",
          q ? (delivery ?? "") : "",
          q ? ballSpeed(delivery) : "",
          q ? labels(q.tags, FORMATS) : "",
          q ? labels(q.tags, LEVELS) : "",
          q ? labels(q.tags, GENDERS) : "",
          q
            ? COUNTRIES.filter((c) => q.tags.includes(c))
                .map((c) => COUNTRY_LABEL[c] ?? c)
                .join("; ")
            : "",
          "",
          "",
          "",
          "",
        ];
      }),
    );
  }
  for (const f of freeHits) {
    const band = freeHitBand(f.guess, f.question.answer);
    const row = [
      date(f.puzzle),
      f.puzzle,
      "",
      "Free Hit",
      OUTCOME[band.mark],
      band.runs,
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      f.guess ?? "",
      f.question.answer,
      f.question.unit,
      // Rounded up like the game's percentText, so a guess just outside a band never reads as inside it.
      f.guess === null ? "" : Math.ceil(percentOff(f.guess, f.question.answer) * 10 - 1e-9) / 10,
    ];
    byPuzzle.set(f.puzzle, [...(byPuzzle.get(f.puzzle) ?? []), row]);
  }
  for (const p of [...byPuzzle.keys()].sort((a, b) => a - b)) rows.push(...(byPuzzle.get(p) ?? []));
  return `${[HEADER, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}
