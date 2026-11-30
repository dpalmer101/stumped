import { describe, expect, it } from "vitest";
import {
  isUk,
  parseSeasonOverride,
  seasonBanner,
  seasonDay,
  seasonDayOn,
  seasonOf,
} from "../../src/engine/season";

const on = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe("season", () => {
  it.each([
    [on(2026, 12, 23, 23), null],
    [on(2026, 12, 24, 0), "christmas-eve"],
    [on(2026, 12, 25, 23), "christmas"],
    [on(2026, 12, 26, 0), "boxing-day"],
    [on(2026, 12, 26, 23), "boxing-day"],
    [on(2026, 12, 27, 0), null],
    [on(2026, 12, 30, 23), null],
    [on(2026, 12, 31, 0), "newyear-eve"],
    [on(2027, 1, 1, 23), "newyear"],
    [on(2027, 1, 2, 0), null],
    [on(2026, 6, 24), null],
  ])("%s is %s in the UK", (now, day) => {
    expect(seasonDayOn(now, true)).toBe(day);
  });

  it("keeps Christmas to the UK but New Year everywhere", () => {
    expect(seasonDayOn(on(2026, 12, 24), false)).toBeNull();
    expect(seasonDayOn(on(2026, 12, 25), false)).toBeNull();
    expect(seasonDayOn(on(2026, 12, 26), false)).toBeNull();
    expect(seasonDayOn(on(2026, 12, 31), false)).toBe("newyear-eve");
    expect(seasonDayOn(on(2027, 1, 1), false)).toBe("newyear");
  });

  it.each([
    [["en-GB"], "UTC", true],
    [["cy-GB"], "UTC", true],
    [["en-gb"], "UTC", true],
    [["en-US", "en-GB"], "America/New_York", true],
    [["en-US"], "Europe/London", true],
    [["en-US"], "America/New_York", false],
    [["en-IE"], "Europe/Dublin", false],
    [["en"], undefined, false],
    [["not a tag!"], "UTC", false],
    [[], "UTC", false],
  ])("languages %j in %s are UK: %s", (languages, zone, uk) => {
    expect(isUk(languages, zone)).toBe(uk);
  });

  it("groups days into seasons", () => {
    expect(seasonOf("christmas-eve")).toBe("christmas");
    expect(seasonOf("christmas")).toBe("christmas");
    expect(seasonOf("boxing-day")).toBe("christmas");
    expect(seasonOf("newyear-eve")).toBe("newyear");
    expect(seasonOf("newyear")).toBe("newyear");
  });

  it("reads ?theme= overrides", () => {
    expect(parseSeasonOverride("christmas")).toBe("christmas");
    expect(parseSeasonOverride("newyear-eve")).toBe("newyear-eve");
    expect(parseSeasonOverride("boxing-day")).toBe("boxing-day");
    expect(parseSeasonOverride("none")).toBeNull();
    expect(parseSeasonOverride("easter")).toBeUndefined();
    expect(parseSeasonOverride(null)).toBeUndefined();
  });

  it("lets an override win over the date", () => {
    expect(seasonDay(on(2026, 6, 1), false, "newyear")).toBe("newyear");
    expect(seasonDay(on(2026, 6, 1), false, "christmas")).toBe("christmas");
    expect(seasonDay(on(2026, 12, 25), true, null)).toBeNull();
    expect(seasonDay(on(2026, 12, 25), true, undefined)).toBe("christmas");
  });

  it("names the right year at New Year", () => {
    expect(seasonBanner("newyear-eve", on(2026, 12, 31))).toBe(
      "Last over of 2026 · See it out in style",
    );
    expect(seasonBanner("newyear", on(2027, 1, 1))).toBe("Happy New Year · First over of 2027");
    // Forced by ?theme= on the wrong side of midnight.
    expect(seasonBanner("newyear-eve", on(2027, 1, 1))).toContain("2026");
    expect(seasonBanner("newyear", on(2026, 12, 31))).toContain("2027");
    expect(seasonBanner("newyear", on(2026, 11, 30))).toContain("2027");
    expect(seasonBanner("newyear-eve", on(2027, 2, 10))).toContain("2026");
  });
});
