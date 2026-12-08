import { expect, test } from "@playwright/test";
import { IDLE_MS } from "../../src/engine/idle";
import { LAUNCH, open } from "./helpers";

const scene = (page: import("@playwright/test").Page) => page.locator(".idle");
// "No scene" is checked once, not retried: scenes run in real time and end within ~4 s, so a
// retrying check would wait out one that shouldn't have started.

/** Home, drawn: the wait only starts once it shows, so fast-forwarding earlier skips nothing. */
async function home(context: import("@playwright/test").BrowserContext) {
  const page = await open(context, LAUNCH);
  await page.getByRole("heading", { name: "Stumped" }).waitFor();
  return page;
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a scene crosses the home screen after the wait, then a different one", async ({
    context,
  }) => {
    const page = await home(context);
    await page.clock.fastForward(IDLE_MS - 1_000);
    expect(await scene(page).count()).toBe(0);
    await page.clock.fastForward(2_000);
    await expect(scene(page)).toBeAttached();
    const first = await scene(page).getAttribute("data-idle");
    await expect(scene(page)).toHaveCount(0, { timeout: 6_000 });
    await page.clock.fastForward(IDLE_MS + 1_000);
    await expect(scene(page)).toBeAttached();
    expect(await scene(page).getAttribute("data-idle")).not.toBe(first);
  });

  test("it never plays away from home", async ({ context }) => {
    const page = await home(context);
    await page.clock.fastForward(IDLE_MS - 20_000);
    await page.getByRole("button", { name: "Walk out to bat" }).click();
    await page.clock.fastForward(IDLE_MS + 1_000);
    expect(await scene(page).count()).toBe(0);
  });

  test("leaving home mid-scene clears it", async ({ context }) => {
    const page = await home(context);
    await page.clock.fastForward(IDLE_MS + 1_000);
    await expect(scene(page)).toBeAttached();
    await page.getByRole("button", { name: "Walk out to bat" }).click();
    expect(await scene(page).count()).toBe(0);
  });

  test("coming back home starts the full wait again", async ({ context }) => {
    const page = await home(context);
    await page.clock.fastForward(IDLE_MS + 1_000);
    await expect(scene(page)).toBeAttached();
    await page.getByRole("button", { name: "Walk out to bat" }).click();
    await page.clock.fastForward(10_000);
    await page.getByRole("button", { name: "Stumped: home" }).click();
    await page.clock.fastForward(IDLE_MS - 5_000);
    expect(await scene(page).count()).toBe(0);
    await page.clock.fastForward(6_000);
    await expect(scene(page)).toBeAttached();
  });

  test("a sheet over home holds it, and closing it starts the full wait", async ({ context }) => {
    const page = await home(context);
    await page.clock.fastForward(IDLE_MS - 10_000);
    await page.getByRole("button", { name: "How to play" }).click();
    await page.clock.fastForward(20_000);
    expect(await scene(page).count()).toBe(0);
    await page.getByRole("button", { name: "Got it" }).click();
    await page.clock.fastForward(IDLE_MS - 5_000);
    expect(await scene(page).count()).toBe(0);
    await page.clock.fastForward(6_000);
    await expect(scene(page)).toBeAttached();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing crosses the home screen", async ({ context }) => {
    const page = await home(context);
    await page.clock.fastForward(IDLE_MS + 1_000);
    expect(await scene(page).count()).toBe(0);
  });
});
