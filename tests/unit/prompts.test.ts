import { describe, expect, it } from "vitest";
import { promptIssues } from "../../tools/prompts";

describe("promptIssues", () => {
  it("passes a short, single-idea prompt", () => {
    expect(
      promptIssues("Name a bowler who took 40 or more County Championship wickets in 2025"),
    ).toEqual([]);
  });

  it("flags length, brackets, several ors, long lists and caveats", () => {
    const issues = promptIssues(
      "Name a team that won a title in the WBBL, WPL, the Hundred, WCPL or Super Smash (or shared one), excluding the 2020 season, up to 2026",
    );
    expect(issues.join("; ")).toMatch(/words/);
    expect(issues.join("; ")).toMatch(/brackets/);
    expect(issues.join("; ")).toMatch(/"or"s/);
    expect(issues.join("; ")).toMatch(/list of/);
    expect(issues.join("; ")).toMatch(/excluding/);
  });
});
