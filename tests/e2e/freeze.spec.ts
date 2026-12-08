import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { FREEZE_MS } from "../../src/engine/freeze";
import { LAUNCH } from "./helpers";

const WINTER = new Date(2026, 11, 10, 14);
const ice = (page: Page) => page.locator(".freeze");

/** Home, drawn: the minute is counted from here. */
async function home(context: BrowserContext, at: Date, query = "") {
  const page = await context.newPage();
  await page.clock.install({ time: at });
  await page.goto(`./${query}`);
  await page.getByRole("heading", { name: "Stumped" }).waitFor();
  return page;
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("in winter a screen left for a minute freezes, and a tap breaks the ice", async ({
    context,
  }) => {
    const page = await home(context, WINTER);
    await page.clock.fastForward(FREEZE_MS - 1_000);
    expect(await ice(page).count()).toBe(0);
    await page.clock.fastForward(2_000);
    await expect(ice(page)).toBeVisible();
    // Frozen: the page underneath can't be used.
    await expect(page.locator("#app")).toHaveJSProperty("inert", true);
    // The frost is still growing, so it's never "stable" for a locator click.
    await page.mouse.click(120, 300);
    await expect(ice(page)).toHaveCount(0);
    await expect(page.locator(".shard").first()).toBeAttached();
    // Still locked while the shards fall, then usable again.
    await expect(page.locator("#app")).toHaveJSProperty("inert", true);
    await expect(page.locator(".shards")).toHaveCount(0, { timeout: 5_000 });
    await expect(page.locator("#app")).toHaveJSProperty("inert", false);
    await page.getByRole("button", { name: "How to play" }).click();
    await expect(page.locator("#htp-title")).toBeVisible();
  });

  test("anything the player does starts the minute again", async ({ context }) => {
    const page = await home(context, WINTER);
    await page.clock.fastForward(FREEZE_MS - 10_000);
    await page.keyboard.press("Shift");
    await page.clock.fastForward(FREEZE_MS - 5_000);
    expect(await ice(page).count()).toBe(0);
    await page.clock.fastForward(6_000);
    await expect(ice(page)).toBeVisible();
  });

  test("the keyboard breaks the ice too", async ({ context }) => {
    const page = await home(context, WINTER);
    await page.clock.fastForward(FREEZE_MS + 1_000);
    await expect(ice(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(ice(page)).toHaveCount(0);
  });

  test("Escape breaks the ice without closing the sheet under it", async ({ context }) => {
    const page = await home(context, WINTER);
    await page.getByRole("button", { name: "How to play" }).click();
    await expect(page.locator("#htp-title")).toBeVisible();
    await page.clock.fastForward(FREEZE_MS + 1_000);
    await expect(ice(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(ice(page)).toHaveCount(0);
    await expect(page.locator(".shards")).toHaveCount(0, { timeout: 5_000 });
    await expect(page.locator("#htp-title")).toBeVisible();
    // Focus goes back where it was.
    await expect(page.getByRole("button", { name: "Got it" })).toBeFocused();
  });

  test("outside winter nothing freezes", async ({ context }) => {
    const page = await home(context, LAUNCH);
    await page.clock.fastForward(FREEZE_MS + 1_000);
    expect(await ice(page).count()).toBe(0);
  });

  test("?freeze freezes outside winter, for testing", async ({ context }) => {
    const page = await home(context, LAUNCH, "?freeze");
    await page.clock.fastForward(FREEZE_MS + 1_000);
    await expect(ice(page)).toBeVisible();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing freezes", async ({ context }) => {
    const page = await home(context, WINTER);
    await page.clock.fastForward(FREEZE_MS + 1_000);
    expect(await ice(page).count()).toBe(0);
  });
});
