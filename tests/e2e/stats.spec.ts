import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, expect, test } from "@playwright/test";
import { NEWS } from "../../src/engine/news";
import { dayIndex } from "../../src/engine/puzzle";
import type { Question, Schedule } from "../../src/engine/types";
import { LAUNCH, open, schedule } from "./helpers";

const QUESTIONS = "src/data/questions";
const pool = new Map(
  readdirSync(QUESTIONS)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => JSON.parse(readFileSync(join(QUESTIONS, f), "utf8")) as Question[])
    .map((q) => [q.id, q]),
);

const DAY = 86_400_000;
const dayFive = new Date(LAUNCH.getTime() + 4 * DAY);
const record = { runs: 17, wickets: 1, balls: ["six", "two", "out", "four", "four", "single"] };

/** Four days played, and day five's over finished when `finishedToday`. */
async function seed(context: BrowserContext, finishedToday = false) {
  const tiers = ["six", "two", null, "four", "four", "single"] as const;
  const runs = { six: 6, two: 2, four: 4, single: 1 };
  const innings = finishedToday
    ? {
        puzzle: 5,
        balls: (schedule.days[4] ?? []).map((questionId, index) => {
          const tier = tiers[index];
          return {
            index,
            puzzle: 5,
            questionId,
            startedAt: 1,
            misses: [],
            result: tier
              ? { kind: "hit", answer: "Someone", tier, runs: runs[tier], ms: 5000 }
              : { kind: "out", dismissal: "Bowled", runs: 0 },
          };
        }),
      }
    : null;
  const saved = {
    version: 1,
    theme: "hundred",
    muted: true,
    seenHelp: true,
    seenNews: NEWS.map((n) => n.id),
    innings,
    history: {
      1: record,
      2: record,
      3: record,
      4: record,
      ...(finishedToday ? { 5: record } : {}),
    },
  };
  await context.addInitScript((value) => {
    localStorage.setItem("stumped", value);
  }, JSON.stringify(saved));
}

test("the home screen has no stats button before the first innings", async ({ context }) => {
  const page = await open(context, LAUNCH);
  await expect(page.getByRole("button", { name: "Walk out to bat" })).toBeVisible();
  await expect(page.getByRole("button", { name: /View your stats/ })).toHaveCount(0);
});

test("View your stats opens the stats page, with strengths, and Back goes home", async ({
  context,
}) => {
  await seed(context);
  const page = await open(context, dayFive);
  const button = page.getByRole("button", { name: /View your stats/ });
  await expect(button).toContainText("Played 4 · Average 17.0 · Best 17 · Streak 4");
  await button.click();

  await expect(page.getByRole("heading", { name: "Your stats" })).toBeVisible();
  await expect(page.getByText("4 innings · 24 balls")).toBeVisible();
  // Strengths come from the day's questions, loaded separately: each ball is its day's question.
  const intl = [1, 2, 3, 4].flatMap((p) =>
    (schedule.days[dayIndex(p, schedule as Schedule)] ?? []).map((id) =>
      pool.get(id)?.tags.includes("international"),
    ),
  );
  const balls = intl.filter(Boolean).length;
  const runs = intl.reduce((n, yes, i) => n + (yes ? ([6, 2, 0, 4, 4, 1][i % 6] ?? 0) : 0), 0);
  expect(balls).toBeGreaterThanOrEqual(8);
  await expect(page.locator(".strength").filter({ hasText: "International" })).toContainText(
    `${(runs / balls).toFixed(1)}`,
  );
  await expect(page.locator(".strength").filter({ hasText: "International" })).toContainText(
    `· ${balls}`,
  );
  await expect(page.getByRole("heading", { name: "Through the over" })).toBeVisible();

  await page.getByRole("button", { name: "Back home" }).click();
  await expect(page.getByRole("button", { name: "Walk out to bat" })).toBeVisible();
});

test("More stats on the scorecard goes back to the scorecard", async ({ context }) => {
  await seed(context, true);
  const page = await open(context, dayFive);
  // A finished over opens on its scorecard.
  await page.getByRole("button", { name: /More stats/ }).click();
  await expect(page.getByRole("heading", { name: "Your stats" })).toBeVisible();
  await page.getByRole("button", { name: "Back to scorecard" }).click();
  await expect(page.locator("#total")).toHaveText("17/1");
});

test("without the question facts, everything but the strengths still shows", async ({
  context,
}) => {
  await seed(context);
  await context.route("**/days/facts.json", (route) => route.abort());
  const page = await open(context, dayFive);
  await page.getByRole("button", { name: /View your stats/ }).click();
  await expect(page.getByText("Couldn't load your strengths.")).toBeVisible();
  await expect(page.locator(".tile").filter({ hasText: "Played" })).toContainText("4");
  await expect(page.getByRole("heading", { name: "Personal bests" })).toBeVisible();
  await expect(page.locator(".strength")).toHaveCount(0);
});

test("Export data shares a CSV of every ball where files can be shared", async ({ context }) => {
  await seed(context);
  await context.addInitScript(() => {
    const w = window as unknown as { shared?: Promise<string> };
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: ShareData) => {
        w.shared = data.files?.[0]?.text() ?? Promise.resolve("");
        return Promise.resolve();
      },
    });
  });
  const page = await open(context, dayFive);
  await page.getByRole("button", { name: /View your stats/ }).click();
  await page.getByRole("button", { name: "Export data" }).click();
  const csv = await page.waitForFunction(
    () => (window as unknown as { shared?: Promise<string> }).shared,
  );
  const lines = ((await csv.jsonValue()) as string).trimEnd().split("\r\n");
  expect(lines).toHaveLength(1 + 4 * 6);
  expect(lines[1]).toMatch(/^2026-11-24,1,On the day,1,Six,6,\w/);
});

test("Export data downloads the CSV where files can't be shared", async ({ context }) => {
  await seed(context);
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
  });
  const page = await open(context, dayFive);
  await page.getByRole("button", { name: /View your stats/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export data" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^stumped-\d{4}-\d{2}-\d{2}\.csv$/);
  await expect(
    page.getByRole("status").filter({ hasText: "Saved to your downloads." }),
  ).toBeVisible();
});
