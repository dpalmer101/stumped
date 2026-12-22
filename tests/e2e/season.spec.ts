import { expect, type Page, test } from "@playwright/test";
import { santaHat } from "../../src/ui/pixels";
import { LAUNCH, open } from "./helpers";

/** Whether the batter on the pitch has a Santa hat, once out in the middle. */
async function batterHasHat(page: Page) {
  await page.getByRole("button", { name: "Walk out to bat" }).click();
  const batter = page.locator('.scene [data-part="batter"]');
  await expect(batter).toBeAttached();
  const brim = santaHat(33, 4, 7).match(/x="(\d+)" y="(\d+)" width="(\d+)"/);
  const [, x, y, width] = brim ?? [];
  return (await batter.locator(`rect[x="${x}"][y="${y}"][width="${width}"]`).count()) === 1;
}

const banner = (page: Page) => page.locator(".season-banner");

test.describe("in the UK", () => {
  test.use({ locale: "en-GB", timezoneId: "Europe/London" });

  test("Christmas Day dresses the home screen", async ({ context }) => {
    const page = await open(context, new Date(2026, 11, 25, 15));
    await expect(banner(page)).toHaveText("Happy Christmas from the pavilion");
    await expect(page.locator(".home.season-christmas .snow")).toBeAttached();
    await expect(page.locator(".home .quote blockquote")).toContainText("Dropped on nought");
    expect(await batterHasHat(page)).toBe(true);
  });

  test("Boxing Day keeps the Christmas look", async ({ context }) => {
    const page = await open(context, new Date(2026, 11, 26, 15));
    await expect(banner(page)).toHaveText("Boxing Day · Turkey sandwiches at tea");
    await expect(page.locator(".home.season-christmas .garland")).toBeVisible();
  });

  test("New Year's Eve gets the night sky and names the year", async ({ context }) => {
    const page = await open(context, new Date(2026, 11, 31, 15));
    await expect(banner(page)).toHaveText("Last over of 2026 · See it out in style");
    await expect(page.locator(".home.season-newyear .sky .big")).toBeVisible();
    expect(await batterHasHat(page)).toBe(false);
  });

  test("an ordinary day has no season", async ({ context }) => {
    const page = await open(context, LAUNCH);
    await expect(page.getByRole("heading", { name: "Stumped" })).toBeVisible();
    await expect(page.locator(".home")).not.toHaveClass(/season-/);
    await expect(banner(page)).toHaveCount(0);
  });

  test("?theme=none hides it", async ({ context }) => {
    const page = await context.newPage();
    await page.clock.install({ time: new Date(2026, 11, 25, 15) });
    await page.goto("./?theme=none");
    await expect(page.getByRole("heading", { name: "Stumped" })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });
});

test.describe("a UK language abroad", () => {
  test.use({ locale: "en-GB", timezoneId: "America/New_York" });

  test("still gets Christmas", async ({ context }) => {
    const page = await open(context, new Date(2026, 11, 25, 15));
    await expect(banner(page)).toHaveText("Happy Christmas from the pavilion");
  });
});

test.describe("a US-English browser in the UK", () => {
  test.use({ locale: "en-US", timezoneId: "Europe/London" });

  test("still gets Christmas", async ({ context }) => {
    const page = await open(context, new Date(2026, 11, 25, 15));
    await expect(banner(page)).toHaveText("Happy Christmas from the pavilion");
  });
});

test.describe("outside the UK", () => {
  test.use({ locale: "en-US", timezoneId: "America/New_York" });

  test("Christmas Day has no Christmas look", async ({ context }) => {
    const page = await open(context, new Date(2026, 11, 25, 15));
    await expect(page.getByRole("heading", { name: "Stumped" })).toBeVisible();
    await expect(page.locator(".home")).not.toHaveClass(/season-/);
  });

  test("New Year's Day still has the New Year look", async ({ context }) => {
    const page = await open(context, new Date(2027, 0, 1, 15));
    await expect(banner(page)).toHaveText("Happy New Year · First over of 2027");
  });

  test("?theme= forces a season on any day", async ({ context }) => {
    const page = await context.newPage();
    await page.clock.install({ time: LAUNCH });
    await page.goto("./?theme=christmas");
    await expect(banner(page)).toHaveText("Happy Christmas from the pavilion");
    await page.goto("./?theme=newyear");
    await expect(banner(page)).toHaveText(/^Happy New Year · First over of \d{4}$/);
  });
});

test("reduced motion hides the snow and holds the fireworks still", async ({ context }) => {
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./?theme=christmas");
  await expect(banner(page)).toBeVisible();
  await expect(page.locator(".snow")).toBeHidden();
  await page.goto("./?theme=newyear");
  await expect(page.locator(".fw").first()).toHaveCSS("animation-play-state", "paused");
});
