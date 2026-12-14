import { describe, expect, it } from "vitest";
import {
  SWIPE_MAX_MS,
  SWIPE_MIN_PX,
  swipeStep,
  WHEEL_GAP_MS,
  WHEEL_MIN_PX,
  WheelSwipe,
} from "../../src/engine/swipe";

describe("swipeStep", () => {
  it("pages forward on a swipe left and back on a swipe right", () => {
    expect(swipeStep(-120, 10, 200)).toBe(1);
    expect(swipeStep(120, -10, 200)).toBe(-1);
  });

  it("ignores short drags and taps", () => {
    expect(swipeStep(-(SWIPE_MIN_PX - 1), 0, 100)).toBe(0);
    expect(swipeStep(0, 0, 50)).toBe(0);
    expect(swipeStep(-SWIPE_MIN_PX, 0, 100)).toBe(1);
  });

  it("ignores scrolling and diagonal drags", () => {
    expect(swipeStep(-20, 300, 200)).toBe(0);
    expect(swipeStep(-100, 60, 200)).toBe(0);
    expect(swipeStep(-100, 50, 200)).toBe(1);
  });

  it("ignores slow drags", () => {
    expect(swipeStep(-200, 0, SWIPE_MAX_MS + 1)).toBe(0);
    expect(swipeStep(-200, 0, SWIPE_MAX_MS)).toBe(1);
  });
});

describe("WheelSwipe", () => {
  /** Feeds events 16ms apart, from `start`, and returns the pages turned. */
  const run = (w: WheelSwipe, deltas: [number, number][], start = 0) =>
    deltas.map(([dx, dy], i) => w.feed(dx, dy, start + i * 16)).filter((s) => s !== 0);

  it("turns one page per swipe, however long it coasts", () => {
    const w = new WheelSwipe();
    expect(
      run(
        w,
        Array.from({ length: 40 }, () => [30, 2]),
      ),
    ).toEqual([1]);
    expect(
      run(
        new WheelSwipe(),
        Array.from({ length: 40 }, () => [-30, 0]),
      ),
    ).toEqual([-1]);
  });

  it("turns again after a pause", () => {
    const w = new WheelSwipe();
    expect(run(w, [[60, 0]])).toEqual([1]);
    expect(run(w, [[60, 0]], 100)).toEqual([]);
    expect(run(w, [[60, 0]], 100 + WHEEL_GAP_MS + 1)).toEqual([1]);
  });

  it("ignores scrolling and small nudges", () => {
    expect(
      run(
        new WheelSwipe(),
        Array.from({ length: 20 }, () => [20, 40]),
      ),
    ).toEqual([]);
    expect(
      run(new WheelSwipe(), [
        [20, 0],
        [20, 0],
      ]),
    ).toEqual([]);
    expect(
      run(new WheelSwipe(), [
        [20, 0],
        [20, 0],
        [WHEEL_MIN_PX - 40, 0],
      ]),
    ).toEqual([1]);
  });

  it("turns again for a new swipe while the last one still coasts", () => {
    const coast = (from: number) =>
      Array.from({ length: 30 }, (_, i): [number, number] => [Math.max(1, from - i * 2), 0]);
    const w = new WheelSwipe();
    expect(run(w, [...coast(60), ...coast(60)])).toEqual([1, 1]);
    expect(
      run(new WheelSwipe(), [...coast(60), ...coast(60).map(([dx]): [number, number] => [-dx, 0])]),
    ).toEqual([1, -1]);
  });

  it("adds up a swipe only within one gesture", () => {
    const w = new WheelSwipe();
    expect(w.feed(40, 0, 0)).toBe(0);
    expect(w.feed(40, 0, WHEEL_GAP_MS + 1)).toBe(0);
  });
});
