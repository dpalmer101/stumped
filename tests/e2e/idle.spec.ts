import { expect, test } from "@playwright/test";
import { LAUNCH, open } from "./helpers";

const scene = (page: import("@playwright/test").Page) => page.locator(".idle");

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a scene crosses the home screen after a minute, then a different one", async ({
    context,
  }) => {
    const page = await open(context, LAUNCH);
    await expect(page.getByRole("heading", { name: "Stumped" })).toBeVisible();
    await page.clock.fastForward(59_000);
    await expect(scene(page)).toHaveCount(0);
    await page.clock.fastForward(2_000);
    await expect(scene(page)).toBeAttached();
    const first = await scene(page).getAttribute("data-idle");
    await expect(scene(page)).toHaveCount(0, { timeout: 6_000 });
    await page.clock.fastForward(61_000);
    await expect(scene(page)).toBeAttached();
    expect(await scene(page).getAttribute("data-idle")).not.toBe(first);
  });

  test("it never plays away from home", async ({ context }) => {
    const page = await open(context, LAUNCH);
    await page.clock.fastForward(40_000);
    await page.getByRole("button", { name: "Walk out to bat" }).click();
    await page.clock.fastForward(61_000);
    await expect(scene(page)).toHaveCount(0);
  });

  test("leaving home mid-scene clears it", async ({ context }) => {
    const page = await open(context, LAUNCH);
    await page.clock.fastForward(61_000);
    await expect(scene(page)).toBeAttached();
    await page.getByRole("button", { name: "Walk out to bat" }).click();
    await expect(scene(page)).toHaveCount(0);
  });

  test("coming back home starts a full minute again", async ({ context }) => {
    const page = await open(context, LAUNCH);
    await page.clock.fastForward(61_000);
    await expect(scene(page)).toBeAttached();
    await page.getByRole("button", { name: "Walk out to bat" }).click();
    await page.clock.fastForward(10_000);
    await page.getByRole("button", { name: "Stumped: home" }).click();
    await page.clock.fastForward(55_000);
    await expect(scene(page)).toHaveCount(0);
    await page.clock.fastForward(6_000);
    await expect(scene(page)).toBeAttached();
  });

  test("a sheet over home holds it, and closing it starts a full minute", async ({ context }) => {
    const page = await open(context, LAUNCH);
    await page.clock.fastForward(50_000);
    await page.getByRole("button", { name: "How to play" }).click();
    await page.clock.fastForward(20_000);
    await expect(scene(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Got it" }).click();
    await page.clock.fastForward(55_000);
    await expect(scene(page)).toHaveCount(0);
    await page.clock.fastForward(6_000);
    await expect(scene(page)).toBeAttached();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing crosses the home screen", async ({ context }) => {
    const page = await open(context, LAUNCH);
    await page.clock.fastForward(61_000);
    await expect(scene(page)).toHaveCount(0);
  });
});
