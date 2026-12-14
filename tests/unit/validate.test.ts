import { describe, expect, it } from "vitest";
import type { Answer, Question } from "../../src/engine/types";
import { validateBank, validateQuestion, verificationKey } from "../../src/engine/validate";
import { groundsQuestion, variedQuestion } from "./fixtures";

const ids = (prefix: string) => Array.from({ length: 6 }, (_, i) => `${prefix}${i}`);
const withId = (id: string): Question => variedQuestion(id, Number(id.slice(1)));

describe("validateQuestion", () => {
  it("accepts a well-formed question", () => {
    expect(validateQuestion(groundsQuestion)).toEqual([]);
  });

  it("needs at least 20 answers", () => {
    const q = { ...groundsQuestion, answers: groundsQuestion.answers.slice(0, 19) };
    expect(validateQuestion(q).join()).toMatch(/needs 20/);
  });

  it("lets a county question have 16 answers, but not 15", () => {
    const county = { ...groundsQuestion, answerType: "county" as const };
    const at = (n: number) => validateQuestion({ ...county, answers: county.answers.slice(0, n) });
    expect(at(16).join()).not.toMatch(/answers, needs/);
    expect(at(15).join()).toMatch(/needs 16/);
  });

  it("checks a Cricsheet query suits the answers", () => {
    const answers = groundsQuestion.answers.map((a) => ({ ...a, cricsheet: a.name }));
    const query = {
      matchTypes: ["Test"],
      gender: "male" as const,
      teamType: "international" as const,
      to: "2025-12-31",
      min: 1,
    };
    const at = (answerType: Question["answerType"], cricsheet: Question["cricsheet"]) =>
      validateQuestion({ ...groundsQuestion, answerType, answers, cricsheet }).join();
    expect(at("country", { ...query, by: "team", stat: "wins" })).not.toMatch(/cricsheet/);
    expect(at("country", { ...query, by: "team", stat: "hundreds" })).toMatch(
      /isn't one for teams/,
    );
    expect(at("ground", { ...query, by: "team", stat: "wins" })).toMatch(/doesn't suit answerType/);
    expect(at("player", { ...query, stat: "wins" })).toMatch(/isn't one for players/);
    expect(at("country", { ...query, teamType: undefined, by: "team", stat: "wins" })).toMatch(
      /needs teamType/,
    );
  });

  describe("answers missing from Cricsheet", () => {
    const query = {
      by: "team" as const,
      matchTypes: ["T20"],
      gender: "male" as const,
      teamType: "international" as const,
      to: "2025-12-31",
      stat: "wins" as const,
      min: 1,
    };
    const reason = "No Afghanistan matches in Cricsheet: 278/3 v Ireland, 2019";
    const answers: Answer[] = groundsQuestion.answers.map((a) => ({ ...a, cricsheet: a.name }));
    const question = (first: Partial<Answer>, by: "team" | "player" = "team"): Question => ({
      ...groundsQuestion,
      answerType: by === "team" ? "country" : "player",
      cricsheet: { ...query, by, stat: by === "team" ? "wins" : "runs" },
      answers: answers.map((a, i) => (i ? a : { ...a, cricsheet: undefined, ...first })),
    });
    const at = (first: Partial<Answer>, by?: "team" | "player") =>
      validateQuestion(question(first, by)).join();

    it("are taken on team questions with a reason", () => {
      expect(at({ missingFromCricsheet: reason })).not.toMatch(/Cricsheet/);
      expect(at({})).toMatch(/needs its Cricsheet id/);
      expect(at({ missingFromCricsheet: " " })).toMatch(/needs a reason/);
    });

    it("aren't taken on player questions or alongside a Cricsheet id", () => {
      expect(at({ missingFromCricsheet: reason }, "player")).toMatch(/only for team questions/);
      expect(at({ missingFromCricsheet: reason, cricsheet: "Afghanistan" })).toMatch(
        /has a Cricsheet id/,
      );
    });

    it("tie their verification to the reason and the hand-set figure", () => {
      const key = (first: Partial<Answer>) => {
        const q = question(first);
        return verificationKey(q, q.answers[0] as Answer);
      };
      const base = { missingFromCricsheet: reason, values: [278] };
      expect(key(base)).not.toBe(key({ ...base, missingFromCricsheet: `${reason}.` }));
      expect(key(base)).not.toBe(key({ ...base, values: [250] }));
      expect(key({ values: [278] })).toBe(key({ values: [250] }));
    });
  });

  it("needs exactly one out-of-the-ground answer", () => {
    const answers = groundsQuestion.answers.map((a) =>
      a.name === "Sabina Park" ? { ...a, tier: "ootg" as const } : a,
    );
    expect(validateQuestion({ ...groundsQuestion, answers }).join()).toMatch(/exactly 1 ootg/);
  });

  it("needs at least two of each other tier", () => {
    const answers = groundsQuestion.answers.map((a) =>
      a.tier === "six" && a.name !== "Hagley Oval" ? { ...a, tier: "four" as const } : a,
    );
    expect(validateQuestion({ ...groundsQuestion, answers }).join()).toMatch(/at least 2 six/);
  });

  it("rejects answers that collide after normalisation", () => {
    const answers = [...groundsQuestion.answers, { name: "Lords", tier: "single" as const }];
    expect(validateQuestion({ ...groundsQuestion, answers }).join()).toMatch(/share key "lords"/);
  });

  it("requires Wikipedia sources, known tags and a valid asOf", () => {
    const errors = validateQuestion({
      ...groundsQuestion,
      sources: ["https://example.com/grounds"],
      tags: ["cricket" as never],
      asOf: "Nov 2026",
    }).join();
    expect(errors).toMatch(/not an English Wikipedia article/);
    expect(errors).toMatch(/unknown tag cricket/);
    expect(errors).toMatch(/asOf/);
    expect(validateQuestion({ ...groundsQuestion, sources: [] }).join()).toMatch(
      /Wikipedia source/,
    );
  });

  it("needs the writer's difficulty rating, each factor 0 to 2", () => {
    expect(validateQuestion({ ...groundsQuestion, rating: undefined })).toEqual([
      "test-grounds: rating.recency must be 0, 1 or 2",
      "test-grounds: rating.breadth must be 0, 1 or 2",
      "test-grounds: rating.conditions must be 0, 1 or 2",
    ]);
    const rating = { recency: 3, breadth: 0, conditions: 0 } as never;
    expect(validateQuestion({ ...groundsQuestion, rating })).toEqual([
      "test-grounds: rating.recency must be 0, 1 or 2",
    ]);
  });

  it("needs a known delivery", () => {
    const { delivery: _, ...none } = groundsQuestion;
    expect(validateQuestion(none)).toEqual([
      "test-grounds: needs a delivery from its difficulty band (docs/CONTENT.md)",
    ]);
    const bumper = { ...groundsQuestion, delivery: "Bumper" } as unknown as Question;
    expect(validateQuestion(bumper)).toHaveLength(1);
  });

  it("needs a value per metric and a reason for overrides", () => {
    const answers = groundsQuestion.answers.map((a, i) =>
      i === 0 ? { ...a, override: { tier: "six" as const, reason: " " } } : { ...a, values: [i] },
    );
    const errors = validateQuestion({
      ...groundsQuestion,
      metrics: [{ label: "Tests hosted", rarerWhen: "lower" }],
      answers,
    }).join();
    expect(errors).toMatch(/"Bourda" needs 1 metric value/);
    expect(errors).toMatch(/override needs a reason/);
  });
});

describe("validateBank", () => {
  const bank = [...ids("a"), ...ids("b")].map(withId);

  it("accepts a valid schedule", () => {
    expect(validateBank(bank, { launchDate: "2026-12-01", days: [ids("a"), ids("b")] })).toEqual(
      [],
    );
  });

  it("checks deliveries against their band, except on days that have started", () => {
    const off = (id: string): Question => ({ ...withId(id), delivery: "Slower ball" });
    const skewed = [
      ...bank.map((q) => (q.id === "a0" || q.id === "b0" ? off(q.id) : q)),
      off("z0"),
    ];
    // Day 1 (a) is under way; day 2 (b) hasn't started, and z0 isn't scheduled.
    const errors = validateBank(
      skewed,
      { launchDate: "2026-12-01", days: [ids("a"), ids("b")] },
      new Date("2026-12-01T00:00:00Z"),
    );
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^b0: difficulty \d+ needs one of .+, not Slower ball$/);
    expect(errors[1]).toMatch(/^z0: /);
  });

  it("flags unknown, repeated and reused questions", () => {
    const errors = validateBank(bank, {
      launchDate: "2026-12-01",
      days: [ids("a"), ["a0", "a0", "b1", "b2", "b3", "zz"]],
    }).join("\n");
    expect(errors).toMatch(/day 2 repeats a question/);
    expect(errors).toMatch(/unknown question zz/);
    expect(errors).toMatch(/reuses a0 from day 1 \(needs 30 days\)/);
  });

  it("allows one question per country a day from day 5; days 1–4 predate the rule", () => {
    const prefixes = ["a", "b", "c", "d", "e"];
    const india = new Set(["a0", "a1", "e0", "e1"]);
    const tagged = prefixes
      .flatMap(ids)
      .map(withId)
      .map((q) => (india.has(q.id) ? { ...q, tags: [...q.tags, "india" as const] } : q));
    const errors = validateBank(tagged, { launchDate: "2026-12-01", days: prefixes.map(ids) });
    expect(errors).toEqual(["day 5: 2 questions about india"]);
  });

  it("flags days without 6 questions and duplicate ids", () => {
    const errors = validateBank([...bank, withId("a0")], {
      launchDate: "2026-12-01",
      days: [ids("a").slice(0, 5)],
    }).join("\n");
    expect(errors).toMatch(/day 1 has 5 questions/);
    expect(errors).toMatch(/duplicate question id a0/);
  });
});
