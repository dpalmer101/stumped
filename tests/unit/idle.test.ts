import { describe, expect, it } from "vitest";
import { IDLE_KINDS, IdleCycle } from "../../src/engine/idle";
import type { ThemeKey } from "../../src/storage";
import { dryRun, lookOf, poseKeys } from "../../src/ui/idle";
import { rng } from "../../src/ui/pixels";
import { THEMES } from "../../src/ui/themes";

const themes = Object.keys(THEMES) as ThemeKey[];
const all = themes.flatMap((theme) => IDLE_KINDS.map((kind) => ({ theme, kind })));

describe("idle cycle", () => {
  it.each([1, 2, 3, 42, 99])(
    "deals every scene each round, never one twice running (seed %i)",
    (seed) => {
      const cycle = new IdleCycle(rng(seed));
      const dealt = Array.from({ length: IDLE_KINDS.length * 40 }, () => cycle.next());
      for (let i = 0; i < dealt.length; i += IDLE_KINDS.length) {
        expect(new Set(dealt.slice(i, i + IDLE_KINDS.length)).size).toBe(IDLE_KINDS.length);
      }
      for (let i = 1; i < dealt.length; i++) expect(dealt[i]).not.toBe(dealt[i - 1]);
    },
  );

  it("doesn't always deal them in the same order", () => {
    const firsts = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => new IdleCycle(rng(seed)).next()));
    expect(firsts.size).toBeGreaterThan(1);
  });
});

/** Where a sprite's transform puts it, from a `translate(xpx, ypx)` key. */
const pos = (transform: unknown) => {
  const m = String(transform).match(/translate\((-?\d+)px, (-?\d+)px\)/);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};
const size = (svg: string) => {
  const m = svg.match(/width="(\d+)" height="(\d+)"/);
  return { w: Number(m?.[1]), h: Number(m?.[2]) };
};

describe("idle scenes", () => {
  it.each(all)("$kind in $theme lasts a couple of seconds", ({ kind, theme }) => {
    const { ms, sprites } = dryRun(kind, theme);
    expect(sprites.length).toBeGreaterThan(0);
    expect(ms).toBeGreaterThanOrEqual(2000);
    expect(ms).toBeLessThanOrEqual(4000);
    for (const s of sprites) expect(s.keys.at(-1)?.[0]).toBeLessThanOrEqual(ms);
  });

  it.each(all)("$kind in $theme comes on from off screen and leaves it", ({ kind, theme }) => {
    const W = 390;
    const H = 780;
    const off = (svg: string, transform: unknown) => {
      const p = pos(transform);
      const { w, h } = size(svg);
      return !!p && (p.x + w <= 0 || p.x >= W || p.y >= H || p.y + h <= 0);
    };
    for (const s of dryRun(kind, theme, W, H).sprites) {
      expect(off(s.svg, s.keys[0]?.[1].transform)).toBe(true);
      expect(off(s.svg, s.keys.at(-1)?.[1].transform)).toBe(true);
    }
  });

  it("shows one pose at a time", () => {
    const keys = poseKeys(
      ["a", "b"],
      [
        [0, "a"],
        [100, "b"],
        [200, "a"],
      ],
      300,
    );
    const opacityAt = (name: string, t: number) =>
      keys[name]?.filter(([at]) => at <= t).at(-1)?.[1].opacity;
    for (const t of [0, 50, 100, 150, 200, 299]) {
      expect((opacityAt("a", t) ?? 0) + (opacityAt("b", t) ?? 0)).toBe(1);
    }
    expect(opacityAt("b", 150)).toBe(1);
  });

  it("dresses each scene in its theme's colours", () => {
    const waves = themes.map((t) =>
      dryRun("wave", t)
        .sprites.map((s) => s.svg)
        .join(""),
    );
    expect(new Set(waves).size).toBe(themes.length);
    for (const t of themes) expect(lookOf(t).ball).toBe(THEMES[t].scene.ball);
  });
});
