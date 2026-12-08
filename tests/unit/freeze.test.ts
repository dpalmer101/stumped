import { describe, expect, it } from "vitest";
import { isWinter } from "../../src/engine/freeze";

describe("winter freeze", () => {
  it.each([
    ["2026-12-01T00:00", true],
    ["2027-01-15T12:00", true],
    ["2027-02-28T23:59", true],
    ["2028-02-29T12:00", true],
    ["2027-03-01T00:00", false],
    ["2026-11-30T23:59", false],
    ["2026-07-04T12:00", false],
  ])("%s is winter: %s", (at, winter) => {
    expect(isWinter(new Date(at))).toBe(winter);
  });
});
