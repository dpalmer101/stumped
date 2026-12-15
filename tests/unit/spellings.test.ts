import { describe, expect, it } from "vitest";
import { createMatcher } from "../../src/engine/match";
import { type SharedSpellings, sharedProblems, withShared } from "../../src/engine/spellings";
import type { Answer, AnswerType, Question } from "../../src/engine/types";

const answer = (name: string, extra: Partial<Answer> = {}): Answer => ({
  name,
  tier: "single",
  ...extra,
});
const question = (
  answers: Answer[],
  answerType: AnswerType = "player",
  decoys?: string[],
): Question => ({
  id: "q",
  prompt: "?",
  category: "c",
  answerType,
  sources: [],
  tags: [],
  answers,
  ...(decoys ? { decoys } : {}),
});
const guess = (q: Question, shared: SharedSpellings, text: string) =>
  createMatcher(withShared(q, shared))(text)?.name;

describe("shared spellings", () => {
  it("count wherever the answer is used, after the question's own", () => {
    const shared = {
      "Ricky Ponting": { aliases: ["Punter"], misspellings: ["Rikki Pointing"] },
    };
    const q = question([answer("Ricky Ponting", { aliases: ["Skipper"] }), answer("Brett Lee")]);
    expect(guess(q, shared, "punter")).toBe("Ricky Ponting");
    expect(guess(q, shared, "Rikki Pointing")).toBe("Ricky Ponting");
    expect(withShared(q, shared).answers[0]?.aliases).toEqual(["Skipper", "Punter"]);
    expect(q.answers[0]?.aliases).toEqual(["Skipper"]);
  });

  it("find the answer by its article, whatever the question calls it", () => {
    const shared = {
      "Mark Wood (cricketer)": { aliases: ["Woody"] },
      "Delhi Capitals": { aliases: ["Delhi Daredevils", "DD"] },
    };
    const verified = (wiki: string) => ({ verified: { wiki, date: "2026-01-01", key: "k" } });
    const wood = question([answer("Mark Wood", verified("Mark Wood (cricketer)"))]);
    expect(guess(wood, shared, "Woody")).toBe("Mark Wood");
    const delhi = question([answer("Delhi Daredevils", verified("Delhi Capitals"))], "team");
    expect(guess(delhi, shared, "DD")).toBe("Delhi Daredevils");
    expect(guess(delhi, shared, "Delhi Capitals")).toBe("Delhi Daredevils");
  });

  it("don't count a title that needed brackets as a name", () => {
    const shared = { "The Oval (Llandudno)": { aliases: ["The Oval, Llandudno"] } };
    const q = question([answer("The Oval, Llandudno", { wiki: "The Oval (Llandudno)" })], "ground");
    expect(guess(q, shared, "The Oval")).toBeUndefined();
  });

  it("skip an answer only found on the article, and answers sharing one", () => {
    const shared = { "Big Bash League": { aliases: ["BBL"] } };
    const wiki = { wiki: "Big Bash League" };
    expect(guess(question([answer("Sydney Sixers", wiki)], "team"), shared, "BBL")).toBeUndefined();
    const both = question([answer("Big Bash League", wiki), answer("KFC Cup", wiki)], "tournament");
    expect(withShared(both, shared)).toBe(both);
  });

  it("leave out a form two answers could claim", () => {
    const shared = {
      "Allan Border": { aliases: ["AB"] },
      "AB de Villiers": { aliases: ["AB"] },
      "Shaun Marsh": { aliases: ["Marsh"] },
      "Gaddafi Stadium": { aliases: ["Lahore"] },
    };
    const ab = question([answer("Allan Border"), answer("AB de Villiers")]);
    expect(guess(ab, shared, "AB")).toBeUndefined();
    expect(guess(question([answer("Allan Border")]), shared, "AB")).toBe("Allan Border");
    const marsh = question([answer("Shaun Marsh"), answer("Mitchell Marsh")]);
    expect(guess(marsh, shared, "Marsh")).toBeUndefined();
    const lahore = question(
      [answer("Gaddafi Stadium"), answer("Lahore Gymkhana Ground")],
      "ground",
    );
    expect(guess(lahore, shared, "Lahore")).toBeUndefined();
  });

  it("leave out a form a decoy shares, and let the question's own spellings win", () => {
    const shared = { "Sam Curran": { aliases: ["Curran"] }, "Steve Waugh": { aliases: ["Tugga"] } };
    const curran = question([answer("Sam Curran")], "player", ["Tom Curran"]);
    expect(guess(curran, shared, "Curran")).toBeUndefined();
    const own = question([answer("Steve Waugh"), answer("Mark Waugh", { aliases: ["Tugga"] })]);
    expect(guess(own, shared, "Tugga")).toBe("Mark Waugh");
  });

  it("leave out a form that could mean an answer verified on a list page", () => {
    const shared = {
      "Old Wanderers": { aliases: ["Johannesburg"] },
      "Wanderers Stadium": { aliases: ["Johannesburg"] },
    };
    const q = question(
      [answer("Old Wanderers"), answer("Wanderers Stadium", { wiki: "List of Test grounds" })],
      "ground",
    );
    expect(guess(q, shared, "Johannesburg")).toBeUndefined();
  });

  it("leave a player's surname to the matcher, which refuses it when a decoy shares it", () => {
    const shared = { "Shahid Afridi": { aliases: ["Afridi"] } };
    const q = question([answer("Shahid Afridi"), answer("Younis Khan")]);
    expect(withShared(q, shared).answers[0]?.aliases).toBeUndefined();
    expect(guess(q, shared, "Afridi")).toBe("Shahid Afridi");
  });

  it("don't add surnames to coaches, umpires and the like", () => {
    const shared = { "Phil Simmons": { aliases: ["Simmons"] } };
    const q = question([answer("Phil Simmons"), answer("Eric Simons")], "other");
    expect(guess(q, shared, "Simons")).toBeUndefined();
    const own = question([answer("Phil Simmons", { aliases: ["Simmons"] })], "other");
    expect(guess(own, shared, "Simmons")).toBe("Phil Simmons");
  });

  it("stay out of a question about the names themselves", () => {
    const shared = { "Mumbai cricket team": { aliases: ["Bombay", "Mumbai"] } };
    const q = question([answer("Bombay", { wiki: "Mumbai cricket team" })], "team");
    expect(guess(q, shared, "Mumbai")).toBe("Bombay");
    expect(guess({ ...q, ownSpellings: true }, shared, "Mumbai")).toBeUndefined();
  });

  it("leave out a wrong spelling that's closer to another answer", () => {
    const shared = { "Kevin Pietersen": { misspellings: ["Peterson"] } };
    const q = question([answer("Kevin Pietersen"), answer("Alviro Petersen")]);
    expect(guess(q, shared, "Peterson")).toBe("Alviro Petersen");
  });

  it("report repeats, unused articles and spellings a question doesn't need", () => {
    const shared = {
      "Ricky Ponting": { aliases: ["Punter"], misspellings: ["punter"] },
      "Nobody Here": { aliases: ["X"] },
    };
    const q = question([answer("Ricky Ponting", { aliases: ["Punter"] })]);
    expect(sharedProblems([q], shared)).toEqual([
      'q: "Ricky Ponting" doesn\'t need "Punter": spellings.json has it',
      'spellings.json: "Ricky Ponting" repeats "punter"',
      'spellings.json: no answer uses "Nobody Here"',
    ]);
  });
});
