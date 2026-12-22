import { describe, expect, it } from "vitest";
import { freeHitBand, percentOff } from "../../src/engine/free-hit";
import type { ThemeKey } from "../../src/storage";
import { flightSvg, landsAt, offAt, ZONES } from "../../src/ui/flight";
import { santaHat } from "../../src/ui/pixels";
import { THEMES } from "../../src/ui/themes";

describe("where Free Hit's ball lands", () => {
  it("is always in the band the guess scored", () => {
    for (const answer of [40, 447, 26_643]) {
      for (let guess = 0; guess <= answer * 2.2; guess += Math.ceil(answer / 900)) {
        const { mark } = freeHitBand(guess, answer);
        const x = landsAt(percentOff(guess, answer));
        const zone = ZONES.find((z) => z.mark === mark);
        expect(x, `${guess} for ${answer}`).toBeGreaterThanOrEqual(zone?.from ?? 0);
        expect(x, `${guess} for ${answer}`).toBeLessThan(zone?.to ?? 0);
      }
    }
  });

  it("is further for a closer guess, and the meter only counts down", () => {
    const offs = Array.from({ length: 101 }, (_, i) => i);
    const lands = offs.map(landsAt);
    expect(lands).toEqual([...lands].sort((a, b) => b - a));
    const meter = Array.from({ length: 300 }, (_, x) => offAt(x));
    expect(meter).toEqual([...meter].sort((a, b) => b - a));
  });

  it("labels every band in every format", () => {
    for (const theme of Object.keys(THEMES) as ThemeKey[]) {
      const svg = flightSvg(theme, 280, "ootg", false, false);
      for (const text of ["1 · within 80%", "2 · within 40%", "12 · within 5%"])
        expect(svg).toContain(text);
      expect(flightSvg(theme, 280, "ootg", true, false) !== svg).toBe(theme !== "hundred");
    }
  });

  it("puts Santa hats on the batter and the fielder only when asked", () => {
    for (const theme of Object.keys(THEMES) as ThemeKey[]) {
      const [batter, fielder] = [santaHat(8, 31, 5), santaHat(44, 31, 5)];
      const festive = flightSvg(theme, 280, "ootg", false, true);
      expect(festive).toContain(batter);
      expect(festive).toContain(fielder);
      expect(festive.replace(batter, "").replace(fielder, "")).toBe(
        flightSvg(theme, 280, "ootg", false, false),
      );
    }
  });
});
