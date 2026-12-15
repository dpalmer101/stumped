import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { FREE_HIT_FROM, type FreeHitQuestion } from "../../src/engine/free-hit";
import { open } from "./helpers";

const SUNDAY = new Date(`${FREE_HIT_FROM}T10:00:00`);
const at = (days: number) => new Date(SUNDAY.getTime() + days * 86_400_000);
const bank = JSON.parse(readFileSync("src/data/free-hit.json", "utf8")) as FreeHitQuestion[];
const q = bank[0] as FreeHitQuestion;

test.use({ reducedMotion: "reduce" });

/** Six timed-out balls: the quickest way to a scorecard. */
async function playOver(page: Page) {
  await page.getByRole("button", { name: "Walk out to bat" }).click();
  await faceAll(page);
}

async function faceAll(page: Page) {
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Face ball" }).click();
    await page.clock.runFor(21_000);
  }
  await page.getByRole("button", { name: "See scorecard" }).click();
  await expect(page.locator("#total")).toBeVisible();
}

async function toReady(context: BrowserContext, when = SUNDAY): Promise<Page> {
  const page = await open(context, when);
  await playOver(page);
  await page.getByRole("button", { name: "Take the Free Hit" }).click();
  return page;
}
const face = (page: Page) => page.getByRole("button", { name: "Face the free hit" }).click();
/** From here time passes only through `page.clock`. */
const stopClock = async (page: Page) =>
  page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
const card = (page: Page) => page.locator(".free-hit-card");

test("a Sunday over ends with one guess, kept out of the total", async ({ context }) => {
  const page = await toReady(context);
  await expect(page.getByText(q.prompt)).toHaveCount(0);
  await face(page);
  await expect(page.getByRole("heading", { name: q.prompt })).toBeVisible();

  const input = page.getByRole("textbox");
  await page.getByRole("button", { name: "Swing" }).click();
  await expect(page.locator("#hint")).toHaveText("Type a number first");
  await input.pressSequentially("x24000");
  await expect(input).toHaveValue("24,000");
  await input.press("Enter");

  // 24,000 is 9.9% below 26,643.
  await expect(page.locator(".free-hit-call")).toHaveText("Six!");
  await expect(page.locator(".free-hit-verdict")).toContainText("10.0% too low (2,643 runs)");
  await page.getByRole("button", { name: "See scorecard" }).click();
  await expect(page.locator("#total")).toContainText("0/6");
  await expect(card(page)).toContainText("26,643");
  await expect(card(page).locator(".free-hit-runs")).toHaveText("6");

  await page.reload();
  await expect(card(page)).toContainText("You said 24,000");
  await expect(page.getByRole("button", { name: "Free Hit" })).toHaveCount(0);
});

test("a guess one out has its own finish, and shares it", async ({ context }) => {
  const page = await toReady(context);
  await face(page);
  await page.getByRole("textbox").fill("26644");
  await page.getByRole("textbox").press("Enter");
  await expect(page.locator(".free-hit-call")).toHaveText("One off!");
  await expect(page.locator(".free-hit-verdict")).toContainText("Just 1 run too high");
  await expect(page.locator(".free-hit-verdict")).toContainText("+12 runs");
  await page.getByRole("button", { name: "See scorecard" }).click();
  await expect(card(page).locator(".tier")).toHaveText("One off");
  await expect(page.locator(".share")).toContainText("➕ Free Hit 🤏");
});

test("other days have no free hit", async ({ context }) => {
  const page = await open(context, at(1));
  await playOver(page);
  await expect(card(page)).toHaveCount(0);
});

test("the clock keeps running through a reload", async ({ context }) => {
  const page = await toReady(context);
  await face(page);
  await page.clock.runFor(10_000);
  await page.reload();
  await expect(page.getByRole("heading", { name: q.prompt })).toBeVisible();
  await page.getByRole("textbox").fill("26643");
  await page.clock.runFor(21_000);
  // What's typed when time runs out is played.
  await expect(page.locator(".free-hit-verdict")).toContainText("Spot on!");
});

test("leaving it until time is up is no guess", async ({ context }) => {
  const page = await toReady(context);
  await face(page);
  const saved = await context.storageState();
  await page.close();
  const later = await context.browser()?.newContext({ storageState: saved });
  if (!later) throw new Error("no browser");
  const back = await open(later, new Date(SUNDAY.getTime() + 3_600_000));
  await expect(back.locator(".free-hit-call").or(card(back))).toContainText(/Timed out/);
  await later.close();
});

test("a second tab can't have another go", async ({ context }) => {
  const one = await toReady(context);
  const two = await open(context, new Date(SUNDAY.getTime() + 300_000));
  await two.getByRole("button", { name: "Take the Free Hit" }).click();
  await face(one);
  await one.getByRole("textbox").fill("100");
  await one.getByRole("textbox").press("Enter");
  await expect(one.locator(".free-hit-call")).toHaveText("Caught!");
  await expect(one.locator(".free-hit-verdict")).toContainText("Not out: it's a free hit");
  await expect(two.getByText("Caught!").first()).toBeVisible();
  await expect(two.getByRole("button", { name: "Face the free hit" })).toHaveCount(0);
});

test("a missing question never blocks the over", async ({ context }) => {
  await context.route("**/days/free-hit-*.json", (route) => route.abort());
  const page = await open(context, SUNDAY);
  await playOver(page);
  await expect(card(page)).toHaveCount(0);
});

test("a question that never arrives doesn't hold up the over, and is tried again", async ({
  context,
}) => {
  let stall = true;
  await context.route("**/days/free-hit-*.json", (route) => (stall ? undefined : route.continue()));
  const page = await open(context, SUNDAY);
  await expect(page.getByRole("button", { name: "Walk out to bat" })).toBeVisible({
    timeout: 2000,
  });
  stall = false;
  await playOver(page);
  await expect(card(page)).toBeVisible();
});

test("a question that arrives late joins the scorecard without losing the player's place", async ({
  context,
}) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  let asked = 0;
  await context.route("**/days/free-hit-*.json", async (route) => {
    if (asked++ === 0) return route.abort();
    await held;
    return route.continue();
  });
  const page = await open(context, SUNDAY);
  await playOver(page);
  const share = page.getByRole("button", { name: "Share" });
  await share.focus();
  release();
  await expect(card(page)).toHaveCount(1);
  await expect(share).toBeFocused();
});

test("one left at midnight can be resumed from the archive", async ({ context }) => {
  const late = new Date(SUNDAY);
  late.setHours(23, 50, 0, 0);
  const page = await toReady(context, late);
  await page.clock.setSystemTime(new Date(late.getTime() + 595_000));
  await face(page);
  await page.clock.setSystemTime(new Date(late.getTime() + 605_000));
  await page.reload();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("button", { name: /^Resume:/ }).click();
  await expect(page.getByRole("heading", { name: q.prompt })).toBeVisible();
});

test("from the archive, a reload comes back to it, and a replay doesn't reopen it", async ({
  context,
}) => {
  const page = await open(context, at(1));
  const sunday = page.locator(".days li").nth(1);
  const archive = () => page.getByRole("button", { name: "Archive", exact: true }).click();
  await archive();
  await sunday.getByRole("button", { name: /^Play:/ }).click();
  await faceAll(page);
  await page.getByRole("button", { name: "Take the Free Hit" }).click();
  await face(page);
  await page.clock.runFor(5000);
  await page.reload();
  await archive();
  await sunday.getByRole("button", { name: /^Resume:/ }).click();
  await expect(page.getByRole("heading", { name: q.prompt })).toBeVisible();
  await page.getByRole("textbox").fill("26643");
  await page.getByRole("textbox").press("Enter");
  await expect(page.locator(".free-hit-verdict")).toContainText("Spot on!");

  await page.getByRole("button", { name: "Stumped: home" }).click();
  await archive();
  await sunday.getByRole("button", { name: /^Play again:/ }).click();
  await faceAll(page);
  await expect(card(page)).toContainText("You said 26,643");
  await expect(page.getByRole("button", { name: "Take the Free Hit" })).toHaveCount(0);
});

test("the owner's reset clears it with the over", async ({ context }) => {
  const page = await toReady(context);
  await face(page);
  await page.getByRole("textbox").fill("26643");
  await page.getByRole("textbox").press("Enter");
  await page.getByRole("button", { name: "See scorecard" }).click();
  const box = await page.locator("#flip").boundingBox();
  if (!box) throw new Error("no innings total");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.runFor(3100);
  await page.mouse.up();
  await page.getByRole("button", { name: "Reset today" }).click();
  await playOver(page);
  await expect(page.getByRole("button", { name: "Take the Free Hit" })).toBeVisible();
});

for (const theme of ["hundred", "village", "test", "oneday"]) {
  test(`${theme}: every Free Hit screen meets WCAG AA and fits the width`, async ({ context }) => {
    await context.addInitScript((t) => {
      const saved = JSON.parse(localStorage.getItem("stumped") ?? "{}");
      localStorage.setItem("stumped", JSON.stringify({ ...saved, theme: t }));
    }, theme);
    const check = async (screen: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        violations.map(
          (v) => `${screen} ${v.id} ${v.nodes.map((n) => n.target + (n.any[0]?.message ?? ""))}`,
        ),
      ).toEqual([]);
      const spill = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(spill, screen).toBeLessThanOrEqual(0);
    };
    const page = await open(context, SUNDAY);
    await playOver(page);
    await check("card");
    await page.getByRole("button", { name: "Take the Free Hit" }).click();
    await check("ready");
    await face(page);
    await check("live");
    await page.getByRole("textbox").fill("26000");
    await page.getByRole("textbox").press("Enter");
    await check("result");
    await page.getByRole("button", { name: "See scorecard" }).click();
    await check("done card");
  });
}

test.describe("in motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a tap brings the ball down, and the answer isn't read out early", async ({ context }) => {
    const page = await toReady(context);
    await face(page);
    await stopClock(page);
    await page.getByRole("textbox").fill("26643");
    await page.getByRole("textbox").press("Enter");
    await page.clock.runFor(1200);
    await expect(page.locator(".flight")).toBeVisible();
    await expect(page.locator("#announce")).not.toContainText("26,643");
    // Not click(), which waits for frames the stopped clock never gives.
    const scene = await page.locator(".flight").boundingBox();
    if (!scene) throw new Error("no scene");
    await page.mouse.click(scene.x + scene.width / 2, scene.y + scene.height / 2);
    // The clock is stopped, so only the tap can have brought it down this soon.
    await page.clock.runFor(900);
    await expect(page.locator(".free-hit-call")).toHaveText("Spot on!");
    await expect(page.locator("#announce")).toContainText("26,643");
  });

  test("a key brings it down too, even before the ground is in view", async ({ context }) => {
    const page = await toReady(context);
    await face(page);
    await stopClock(page);
    await page.getByRole("textbox").fill("26643");
    await page.getByRole("textbox").press("Enter");
    await page.clock.runFor(300);
    await page.keyboard.press("Space");
    await page.clock.runFor(1500);
    await expect(page.locator(".free-hit-call")).toHaveText("Spot on!");
  });
});
