import { describe, expect, it } from "vitest";
import type { FreeHitQuestion } from "../../src/engine/free-hit";
import {
  computeInsights,
  DELIVERIES_FROM,
  factsLookup,
  freeHitInsights,
  MIN_BALLS,
  type QuestionFacts,
} from "../../src/engine/insights";
import type { BallMark, History, InningsRecord } from "../../src/engine/stats";
import type { Schedule } from "../../src/engine/types";

// A Tuesday, so puzzle 1 is a Tuesday and puzzle 6 a Sunday.
const LAUNCH = "2026-11-24";

const fact = (over: Partial<QuestionFacts> = {}): QuestionFacts => ({
  answerType: "ground",
  delivery: "Fast ball",
  tags: ["men", "international", "test", "england"],
  ...over,
});
const t20Pakistan = fact({
  answerType: "player",
  delivery: "Slower ball",
  tags: ["men", "international", "t20", "pakistan"],
});
const day = (...qs: QuestionFacts[]) => qs;
const record = (balls: BallMark[], archive = false) => {
  const runs = balls.reduce(
    (n, m) => n + { ootg: 12, six: 6, four: 4, two: 2, single: 1, out: 0 }[m],
    0,
  );
  const wickets = balls.filter((m) => m === "out").length;
  return archive ? { runs, wickets, balls, archive: true as const } : { runs, wickets, balls };
};

describe("computeInsights", () => {
  it("is empty with no history", () => {
    const i = computeInsights({}, () => null, LAUNCH);
    expect(i.balls).toEqual({ balls: 0, hits: 0, runs: 0, sixOrBetter: 0 });
    expect(i.groups).toEqual([]);
    expect(i.sweetSpot).toBeNull();
    expect(i.form).toEqual([]);
    expect(i.bests.score).toBeNull();
  });

  it("matches each ball to its day's question by position", () => {
    // Ball 1 is always the T20 Pakistan question, the rest Test grounds.
    const facts = () => day(t20Pakistan, fact(), fact(), fact(), fact(), fact());
    const history: History = {};
    for (let p = 1; p <= 8; p++)
      history[p] = record(["six", "out", "single", "single", "single", "single"]);
    const i = computeInsights(history, facts, LAUNCH);
    const format = i.groups.find((g) => g.title === "Format");
    expect(format?.rows.map((r) => [r.label, r.balls, r.runs])).toEqual([
      ["T20", 8, 48],
      ["Test", 40, 32],
    ]);
    expect(i.sweetSpot?.label).toBe("T20 Pakistan");
    expect(i.nemesis?.label).toBe("Test grounds");
    expect(
      computeInsights(
        history,
        () =>
          day(
            ...Array.from({ length: 6 }, () =>
              fact({ answerType: "country", tags: ["men", "test"] }),
            ),
          ),
        LAUNCH,
      ).sweetSpot?.label,
    ).toBe("Test countries");
  });

  it("counts overs from before deliveries as regular, unless replayed from the archive", () => {
    const facts = () => day(...Array.from({ length: 6 }, () => fact({ delivery: "Fast ball" })));
    const history: History = {};
    for (let p = 1; p < DELIVERIES_FROM; p++)
      history[p] = record(["six", "six", "six", "six", "six", "six"]);
    for (let p = DELIVERIES_FROM; p < DELIVERIES_FROM + 2; p++)
      history[p] = record(["two", "two", "two", "two", "two", "two"]);
    const delivery = (h: History) =>
      computeInsights(h, facts, LAUNCH)
        .groups.find((g) => g.title === "Delivery")
        ?.rows.map((r) => [r.label, r.balls]);
    expect(delivery(history)).toEqual([
      ["Regular", 12],
      ["Fast", 12],
    ]);
    history[1] = { ...(history[1] as InningsRecord), archive: true };
    history[2] = { ...(history[2] as InningsRecord), archive: true };
    expect(delivery(history)).toEqual([["Fast", 24]]);
  });

  it("groups deliveries by speed, counting balls with none as regular", () => {
    const facts = () =>
      day(
        fact({ delivery: "Fast ball" }),
        fact({ delivery: "Slower ball" }),
        fact({ delivery: "Googly" }),
        fact({ delivery: "Yorker" }),
        fact({}),
        fact({ delivery: undefined }),
      );
    const history: History = {};
    for (let p = DELIVERIES_FROM; p < DELIVERIES_FROM + MIN_BALLS; p++)
      history[p] = record(["six", "two", "four", "four", "four", "four"]);
    const rows = computeInsights(history, facts, LAUNCH).groups.find(
      (g) => g.title === "Delivery",
    )?.rows;
    expect(rows?.map((r) => [r.label, r.balls])).toEqual([
      ["Fast", 16],
      ["Regular", 24],
      ["Slow", 8],
    ]);
  });

  it("doesn't score a strength with too few balls, and lists it last", () => {
    const facts = () => day(t20Pakistan, fact(), fact(), fact(), fact(), fact());
    const history: History = {
      1: record(["ootg", "single", "single", "single", "single", "single"]),
    };
    for (let p = 2; p <= MIN_BALLS / 5 + 1; p++)
      history[p] = record(["out", "single", "single", "single", "single", "single"]);
    const rows = computeInsights(history, facts, LAUNCH).groups.find(
      (g) => g.title === "Format",
    )?.rows;
    expect(rows?.map((r) => [r.label, r.enough])).toEqual([
      ["Test", true],
      ["T20", false],
    ]);
  });

  it("counts balls on days with unknown questions everywhere but the strengths", () => {
    const i = computeInsights(
      { 3: record(["four", "four", "four", "four", "four", "out"]) },
      () => null,
      LAUNCH,
    );
    expect(i.balls).toMatchObject({ balls: 6, hits: 5, runs: 20 });
    expect(i.groups).toEqual([]);
    expect(i.byBall[5]).toEqual({ rate: 0, outs: 1, balls: 1 });
  });

  it("finds the longest run of balls without a wicket across innings", () => {
    const i = computeInsights(
      {
        1: record(["out", "two", "two", "two", "two", "two"]),
        2: record(["two", "two", "two", "out", "two", "two"]),
      },
      () => null,
      LAUNCH,
    );
    expect(i.longestStand).toBe(8);
    expect(i.noWickets).toBe(0);
    expect(i.wicketsPerInnings).toBe(1);
  });

  it("averages by weekday, Monday first, and splits archive plays", () => {
    const i = computeInsights(
      {
        1: record(["four", "four", "four", "four", "four", "four"]),
        7: record(["single", "out", "out", "out", "out", "out"], true),
      },
      () => null,
      LAUNCH,
    );
    // Puzzle 1 is a Tuesday, puzzle 7 a Monday.
    expect(i.byWeekday).toEqual([1, 24, null, null, null, null, null]);
    expect(i.onTheDay).toEqual({ played: 1, average: 24 });
    expect(i.archive).toEqual({ played: 1, average: 1 });
  });

  it("keeps the latest 14 innings for form and averages the last 7", () => {
    const history: History = {};
    for (let p = 1; p <= 20; p++)
      history[p] = record(
        p > 13
          ? ["two", "out", "out", "out", "out", "out"]
          : ["out", "out", "out", "out", "out", "out"],
      );
    const i = computeInsights(history, () => null, LAUNCH);
    expect(i.form.map((f) => f.puzzle)).toEqual(Array.from({ length: 14 }, (_, k) => k + 7));
    expect(i.recentAverage).toBe(2);
  });

  it("has no recent average before 7 innings", () => {
    expect(
      computeInsights({ 1: record(["two", "two", "two", "two", "two", "two"]) }, () => null, LAUNCH)
        .recentAverage,
    ).toBeNull();
  });

  it("records personal bests with the day they came on", () => {
    const i = computeInsights(
      {
        2: record(["ootg", "ootg", "out", "six", "single", "single"]),
        5: record(["six", "six", "six", "four", "four", "four"]),
      },
      () => null,
      LAUNCH,
    );
    expect(i.bests.score).toEqual({ value: 32, puzzle: 2 });
    expect(i.bests.outOfTheGround).toEqual({ value: 2, puzzle: 2 });
    expect(i.bests.boundaries).toEqual({ value: 6, puzzle: 5 });
  });
});

describe("facts", () => {
  it("finds a puzzle's questions through the schedule, wrap and segments included", () => {
    const days = [0, 1, 2, 3].map((n) => [fact({ tags: [`d${n}` as never] })]);
    const tagOf = (lookup: (p: number) => QuestionFacts[] | null, p: number) =>
      lookup(p)?.[0]?.tags[0];
    const plain: Schedule = { launchDate: LAUNCH, days: [[], [], [], []] };
    expect([1, 2, 4, 5].map((p) => tagOf(factsLookup(days, plain), p))).toEqual([
      "d0",
      "d1",
      "d3",
      "d0",
    ]);
    // From puzzle 3, play day 2 onwards, wrapping round the first 3 days.
    const segmented: Schedule = { ...plain, segments: [{ from: 3, start: 2, size: 3 }] };
    expect([1, 2, 3, 4, 5].map((p) => tagOf(factsLookup(days, segmented), p))).toEqual([
      "d0",
      "d1",
      "d2",
      "d0",
      "d1",
    ]);
    expect(factsLookup([], plain)(1)).toBeNull();
  });
});

describe("freeHitInsights", () => {
  const q = (unit: string, answer: number): FreeHitQuestion => ({
    id: `${unit}-${answer}`,
    prompt: "",
    unit,
    answer,
  });

  it("is empty with no goes", () => {
    expect(freeHitInsights([])).toEqual({
      played: 0,
      averageOff: null,
      closest: null,
      bullseyes: 0,
      byUnit: [],
    });
  });

  it("averages the goes with a guess, and counts one-away guesses as bullseyes", () => {
    const i = freeHitInsights([
      { question: q("runs", 1000), guess: 900 },
      { question: q("balls", 200), guess: 199 },
      { question: q("runs", 100), guess: null },
    ]);
    expect(i.played).toBe(3);
    expect(i.averageOff).toBeCloseTo(5.25);
    expect(i.closest?.question.unit).toBe("balls");
    expect(i.bullseyes).toBe(1);
    expect(i.byUnit.map((u) => u.unit)).toEqual(["balls", "runs"]);
  });
});
