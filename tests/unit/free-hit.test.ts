import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freeHitFileName, schedule } from "../../src/data";
import {
  bullseye,
  FREE_HIT_BANDS,
  FREE_HIT_FROM,
  FREE_HIT_MS,
  freeHitBand,
  freeHitNumber,
  freeHitTimeLeft,
  MAX_DIGITS,
  mergeFreeHits,
  parseGuess,
  percentOff,
  percentText,
  playFreeHit,
  tickFreeHit,
} from "../../src/engine/free-hit";
import { newInnings } from "../../src/engine/innings";
import { puzzleDate } from "../../src/engine/puzzle";
import { shareText } from "../../src/engine/share";
import { freeHitResult } from "../../src/ui/free-hit";
import { checkFreeHits, infoboxFigure, playableFreeHit, readFreeHits } from "../../tools/free-hit";

const runs = (guess: number | null, answer = 1000) => freeHitBand(guess, answer).runs;

describe("free hit scoring", () => {
  it.each([
    [0, 12],
    [50, 12],
    [51, 6],
    [100, 6],
    [101, 4],
    [200, 4],
    [201, 2],
    [400, 2],
    [401, 1],
    [800, 1],
    [801, 0],
  ])("%i out of 1,000 away, either way, scores %i", (off, score) => {
    expect(runs(1000 + off)).toBe(score);
    expect(runs(1000 - off)).toBe(score);
  });

  it("scores nothing for no guess, zero or a wild one", () => {
    expect([runs(null), runs(0), runs(9_999_999)]).toEqual([0, 0, 0]);
  });

  it("picks out exact and one off, either way, for the same 12 runs", () => {
    expect([1000, 1001, 999, 1002, 998].map((g) => bullseye(g, 1000))).toEqual([
      "exact",
      "one",
      "one",
      null,
      null,
    ]);
    expect(bullseye(null, 1)).toBeNull();
    expect([1000, 1001].map((g) => runs(g))).toEqual([12, 12]);
  });

  it("keeps the limits exact for awkward answers", () => {
    // 5% of 26,643 is 1332.15.
    expect(runs(26_643 + 1332, 26_643)).toBe(12);
    expect(runs(26_643 + 1333, 26_643)).toBe(6);
  });

  it("never shows a guess just outside a band as inside it", () => {
    for (const { within } of FREE_HIT_BANDS) {
      expect(percentText(within)).toBe(`${within}.0%`);
      expect(percentText(within + 0.001)).toBe(`${within}.1%`);
    }
    expect(percentText(0)).toBe("0.0%");
    expect(percentText(percentOff(9_999_999, 400))).toBe("Over 999%");
  });
});

describe("free hit guesses", () => {
  it("reads numbers as people type them", () => {
    expect(parseGuess("26,643")).toBe(26_643);
    expect(parseGuess(" 26 643 runs")).toBe(26_643);
    expect(parseGuess("007")).toBe(7);
    expect(parseGuess("lots")).toBeNull();
    expect(parseGuess("")).toBeNull();
    expect(parseGuess("1".repeat(20))).toBe(Number("1".repeat(MAX_DIGITS)));
  });

  it("takes one guess only", () => {
    const done = playFreeHit({ startedAt: 0 }, "500");
    expect(done.guess).toBe(500);
    expect(playFreeHit(done, "900")).toBe(done);
  });

  it("plays whatever is typed when time runs out, and nothing typed is no guess", () => {
    const play = { startedAt: 1000 };
    expect(tickFreeHit(play, 1000 + FREE_HIT_MS - 1, "500")).toBe(play);
    expect(tickFreeHit(play, 1000 + FREE_HIT_MS, "500").guess).toBe(500);
    expect(tickFreeHit(play, 1000 + FREE_HIT_MS).guess).toBeNull();
    expect(freeHitTimeLeft(play, 1000)).toBe(FREE_HIT_MS);
  });

  it("merges tabs: a finished go stands, then the earlier start", () => {
    const done = { startedAt: 50, guess: 7 };
    expect(mergeFreeHits({ 1: { startedAt: 10 } }, { 1: done })).toEqual({ 1: done });
    expect(mergeFreeHits({ 1: done }, { 1: { startedAt: 10 }, 2: { startedAt: 3 } })).toEqual({
      1: done,
      2: { startedAt: 3 },
    });
    expect(mergeFreeHits({ 1: { startedAt: 9 } }, { 1: { startedAt: 5 } })[1]?.startedAt).toBe(5);
  });
});

describe("which Sundays have one", () => {
  it("numbers every Sunday from the first, and no other day", () => {
    const numbers = Array.from({ length: 80 }, (_, i) => [
      freeHitNumber(i + 1, schedule.launchDate),
      puzzleDate(i + 1, schedule.launchDate),
    ]) as [number | null, Date][];
    const withOne = numbers.filter(([n]) => n !== null);
    expect(withOne.map(([n]) => n)).toEqual(withOne.map((_, i) => i + 1));
    expect(withOne.every(([, d]) => d.getDay() === 0)).toBe(true);
    const first = withOne[0]?.[1];
    expect(`${first?.getFullYear()}-${(first?.getMonth() ?? 0) + 1}-${first?.getDate()}`).toBe(
      FREE_HIT_FROM,
    );
  });
});

describe("the share text", () => {
  it("gives Free Hit a line of its own, outside the total", () => {
    const innings = newInnings(27, ["a", "b", "c", "d", "e", "f"]);
    const plain = shareText(innings, "https://x/");
    expect(plain).not.toContain("Free Hit");
    const withFreeHit = shareText(innings, "https://x/", 0, "four");
    expect(shareText(innings, "https://x/", 0, "out")).toContain("➕ Free Hit 0️⃣\n");
    expect(shareText(innings, "https://x/", 0, "exact")).toContain("➕ Free Hit 🎯\n");
    expect(withFreeHit.replace("\n➕ Free Hit 4️⃣", "")).toBe(plain);
  });
});

describe("the Free Hit bank", () => {
  const bank = readFreeHits();

  it("has a year of Sundays, each question once", () => {
    expect(bank.length).toBeGreaterThanOrEqual(52);
    expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length);
    expect(new Set(bank.map((q) => q.prompt)).size).toBe(bank.length);
    expect(new Set(bank.map((q) => q.source.article)).size).toBe(bank.length);
  });

  it.each(bank.map((q) => [q.id, q] as const))("%s is complete", (_id, q) => {
    expect(Number.isInteger(q.answer)).toBe(true);
    expect(q.answer).toBeGreaterThanOrEqual(40);
    // The longest guess has to be able to be too high.
    expect(String(q.answer).length).toBeLessThan(MAX_DIGITS);
    expect(q.verified).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(q.prompt).toContain(q.unit);
    // Put into the page as they are.
    expect(q.prompt + q.unit).not.toMatch(/[<>&"]/);
  });

  it("publishes a file for each, without its source", () => {
    const file = JSON.parse(readFileSync(`public/${freeHitFileName(1)}`, "utf8"));
    expect(Object.keys(file)).toEqual(["id", "prompt", "unit", "answer"]);
    expect(file.answer).toBe(bank[0]?.answer);
  });
});

describe("npm run content:free-hit", () => {
  it("runs a command the tool has", () => {
    const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
    const command = scripts["content:free-hit"].split(" ").at(-1);
    expect(readFileSync("tools/content.ts", "utf8")).toContain(
      `"${command}": () => verifyFreeHits()`,
    );
  });
});

describe("infoboxFigure", () => {
  const box = `| column1 = [[Test cricket|Test]]
 | runs1 = 1,256<ref>note 99</ref>
| column2 = [[First-class cricket|FC]]
| runs2 = 2,192
| wickets2 = –`;
  const source = (format: string, stat: "runs" | "wickets") => ({ article: "X", format, stat });

  it("reads the column for the format", () => {
    expect(infoboxFigure(box, source("Test cricket", "runs"))).toBe(1256);
    expect(infoboxFigure(box, source("First-class cricket", "runs"))).toBe(2192);
  });

  it("is null for a missing format or figure", () => {
    expect(infoboxFigure(box, source("List A cricket", "runs"))).toBeNull();
    expect(infoboxFigure(box, source("First-class cricket", "wickets"))).toBeNull();
    expect(infoboxFigure(box, source("Test cricket", "wickets"))).toBeNull();
  });
});

describe("the result", () => {
  it("counts one of a thing in the singular", () => {
    const near = (unit: string) =>
      freeHitResult({ id: "x", prompt: "?", unit, answer: 447 }, 446).match(
        /Just <b>1 (\w+)<\/b> too low/,
      )?.[1];
    expect(["matches", "balls", "wickets", "runs"].map(near)).toEqual([
      "match",
      "ball",
      "wicket",
      "run",
    ]);
  });
});

describe("started Sundays stay as they went live", () => {
  afterEach(() => vi.unstubAllGlobals());
  const bank = readFreeHits();
  const started = new Date("2026-12-28T12:00:00Z");
  /** A live site with these files, recording which were asked for. */
  function live(file: (n: number) => unknown) {
    const asked: number[] = [];
    vi.stubGlobal("fetch", async (url: URL) => {
      const n = Number(url.pathname.match(/free-hit-(\d+)/)?.[1]);
      asked.push(n);
      const body = file(n);
      return new Response(JSON.stringify(body ?? null), { status: body ? 200 : 404 });
    });
    return asked;
  }
  const same = (n: number) => playableFreeHit(bank[n - 1] as (typeof bank)[number]);
  const check = (now = started) => checkFreeHits("https://x/stumped/days/locks.json", now);

  it("checks each one so far, and no later ones", async () => {
    const asked = live(same);
    await check();
    expect(asked).toEqual([1, 2]);
  });

  it("starts with the first place in the world to reach Sunday", async () => {
    const asked = live(same);
    await check(new Date("2026-12-19T08:00:00Z"));
    expect(asked).toEqual([]);
    await check(new Date("2026-12-19T11:00:00Z"));
    expect(asked).toEqual([1]);
  });

  it("fails on a changed answer, but not on one that was never live", async () => {
    live((n) => (n === 2 ? { ...same(2), answer: 1 } : same(n)));
    await expect(check()).rejects.toThrow("Sunday 2");
    live(() => null);
    await expect(check()).resolves.toBeUndefined();
  });
});
