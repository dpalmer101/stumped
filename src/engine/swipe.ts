/** Shortest horizontal travel, in CSS pixels, that counts as a swipe. */
export const SWIPE_MIN_PX = 50;
/** Longer than this and it's a slow drag or a press, not a swipe. */
export const SWIPE_MAX_MS = 800;

/**
 * Which way a finished one-finger drag pages: +1 for the next item (swiped left), -1 for the
 * previous (swiped right), 0 for neither. It has to be mostly sideways, so scrolling down a long
 * list never turns the page.
 */
export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (ms > SWIPE_MAX_MS || Math.abs(dx) < SWIPE_MIN_PX) return 0;
  if (Math.abs(dx) < 2 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

/** Sideways wheel travel, in CSS pixels, that counts as a trackpad swipe. */
export const WHEEL_MIN_PX = 50;
/** A pause this long between wheel events ends one trackpad gesture. */
export const WHEEL_GAP_MS = 300;

/** A sideways delta this many times the last one is fresh fingers, not the coast dying down. */
const WHEEL_SURGE = 2;

/**
 * Turns a trackpad's stream of wheel events into page turns: one per two-finger swipe. Events keep
 * coming while the swipe coasts to a stop, so after turning a page it waits for a pause, a swipe
 * the other way, or a surge that only a new swipe makes.
 */
export class WheelSwipe {
  private sum = 0;
  private last = Number.NEGATIVE_INFINITY;
  private lastDx = 0;
  private spent = false;

  /** `dx` as the wheel event's deltaX: positive when the fingers move left, so the next page. */
  feed(dx: number, dy: number, ms: number): -1 | 0 | 1 {
    const fresh =
      ms - this.last > WHEEL_GAP_MS ||
      (this.spent &&
        dx !== 0 &&
        (Math.sign(dx) !== Math.sign(this.lastDx) ||
          Math.abs(dx) >= WHEEL_SURGE * Math.abs(this.lastDx) + 1));
    if (fresh) {
      this.sum = 0;
      this.spent = false;
    }
    this.last = ms;
    if (dx !== 0) this.lastDx = dx;
    if (this.spent || Math.abs(dx) <= Math.abs(dy)) return 0;
    this.sum += dx;
    if (Math.abs(this.sum) < WHEEL_MIN_PX) return 0;
    this.spent = true;
    return this.sum > 0 ? 1 : -1;
  }
}
