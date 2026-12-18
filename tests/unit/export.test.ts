import { describe, expect, it } from "vitest";
import { historyCsv } from "../../src/engine/export";
import type { FreeHitQuestion } from "../../src/engine/free-hit";
import { DELIVERIES_FROM, type QuestionFacts } from "../../src/engine/insights";
import type { History } from "../../src/engine/stats";

const LAUNCH = "2026-11-24";
const q: QuestionFacts = {
  answerType: "ground",
  delivery: "Fast ball",
  tags: ["men", "t20", "international", "england", "india"],
};
const facts = () => Array.from({ length: 6 }, () => q);
const lines = (csv: string) => csv.trimEnd().split("\r\n");

describe("historyCsv", () => {
  it("writes a row per ball with its question's facts", () => {
    const history: History = {
      [DELIVERIES_FROM]: {
        runs: 9,
        wickets: 1,
        balls: ["six", "out", "two", "single", "single", "single"],
      },
    };
    const [header, first, second] = lines(historyCsv(history, facts, [], LAUNCH));
    expect(header).toBe(
      "date,over,played,ball,outcome,runs,answer type,delivery,speed,format,level,men's or women's,country,guess,answer,unit,% off",
    );
    expect(first).toBe(
      `2026-11-26,${DELIVERIES_FROM},On the day,1,Six,6,Ground,Fast ball,Fast,T20,International,Men's,England; India,,,,`,
    );
    expect(second?.split(",").slice(4, 6)).toEqual(["Out", "0"]);
  });

  it("leaves question columns empty when facts are unknown, and drops pre-delivery deliveries", () => {
    const history: History = {
      1: {
        runs: 6,
        wickets: 0,
        balls: ["single", "single", "single", "single", "single", "single"],
      },
      2: {
        runs: 6,
        wickets: 0,
        balls: ["single", "single", "single", "single", "single", "single"],
        archive: true,
      },
    };
    const known = lines(historyCsv(history, (p) => (p === 1 ? facts() : null), [], LAUNCH));
    expect(known[1]?.split(",").slice(7, 9)).toEqual(["", "Regular"]);
    expect(known[7]).toBe("2026-11-25,2,Archive,1,Single,1,,,,,,,,,,,");
  });

  it("adds Free Hits in date order, with guess, answer and % off", () => {
    const question: FreeHitQuestion = { id: "x", prompt: "How many?", unit: "runs", answer: 200 };
    const history: History = {
      30: {
        runs: 6,
        wickets: 0,
        balls: ["single", "single", "single", "single", "single", "single"],
      },
    };
    const rows = lines(
      historyCsv(
        history,
        () => null,
        [
          { puzzle: 27, question, guess: 215 },
          { puzzle: 34, question, guess: null },
        ],
        LAUNCH,
      ),
    );
    expect(rows[1]).toBe("2026-12-20,27,,Free Hit,Six,6,,,,,,,,215,200,runs,7.5");
    expect(rows[2]?.startsWith("2026-12-23,30,On the day,1,")).toBe(true);
    expect(rows.at(-1)).toBe("2026-12-27,34,,Free Hit,Out,0,,,,,,,,,200,runs,");
  });

  it("rounds % off up, so it never reads as inside a band it missed", () => {
    const question: FreeHitQuestion = { id: "x", prompt: "How many?", unit: "runs", answer: 4001 };
    const [, row] = lines(
      historyCsv({}, () => null, [{ puzzle: 27, question, guess: 4202 }], LAUNCH),
    );
    expect(row).toBe("2026-12-20,27,,Free Hit,Six,6,,,,,,,,4202,4001,runs,5.1");
  });

  it("escapes commas and quotes, and defuses formulas", () => {
    const odd: QuestionFacts = { answerType: "player", delivery: '=HYPERLINK("x"), y', tags: [] };
    const history: History = { 5: { runs: 1, wickets: 0, balls: ["single"] } };
    const [, row] = lines(historyCsv(history, () => [odd], [], LAUNCH));
    expect(row).toContain(`"'=HYPERLINK(""x""), y"`);
  });
});
