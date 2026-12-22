import { bullseye, FREE_HIT_BANDS, percentOff, percentText } from "../engine/free-hit";
import type { BallMark } from "../engine/stats";
import type { ThemeKey } from "../storage";
import { NIGHT_ALPHA, NIGHT_TINT, WIPE_IN, wipeKeys, wipeSvg } from "./landing";
import { crowd, P, px, santaHat } from "./pixels";
import { THEMES } from "./themes";

/**
 * The Free Hit's shot, seen side-on: a ground 330 pixels long, shown 90 at a time, with each
 * scoring band a stretch of it. The closer the guess, the further the ball carries.
 */
const WORLD = 330;
const VIEW = 90;
const BAT_X = 14;
const GROUND = 45;
const SINGLE = 60;
const TWO = 104;
const FOUR = 150;
const STAND = 190;
const WALL = 236;
const FARTHEST = 300;
/** Clear of the back of the stand, so the biggest hits are seen to leave the ground. */
const OUTSIDE = 262;
const SHORTEST = 28;

/** Each band's stretch of ground, nearest first. */
export const ZONES: readonly { mark: BallMark; from: number; to: number }[] = [
  { mark: "out", from: BAT_X + 2, to: SINGLE },
  { mark: "single", from: SINGLE, to: TWO },
  { mark: "two", from: TWO, to: FOUR },
  { mark: "four", from: FOUR, to: STAND },
  { mark: "six", from: STAND, to: WALL },
  { mark: "ootg", from: WALL, to: WORLD },
];
const within = (m: BallMark) => FREE_HIT_BANDS.find((b) => b.mark === m)?.within ?? 100;
/** [percent off, distance] at each line between bands. */
const KNOTS: readonly [number, number][] = [
  [100, SHORTEST],
  [within("single"), SINGLE],
  [within("two"), TWO],
  [within("four"), FOUR],
  [within("six"), STAND],
  [within("ootg"), WALL],
  [0, FARTHEST],
];

/** Where a guess this far off comes down. */
export function landsAt(off: number): number {
  if (off >= 100) return SHORTEST;
  const closest = within("ootg");
  if (off <= closest) return Math.round(FARTHEST - (off / closest) * (FARTHEST - OUTSIDE));
  const i = KNOTS.findIndex(([o]) => off > o);
  const [o0, x0] = KNOTS[i - 1] as [number, number];
  const [o1, x1] = KNOTS[i] as [number, number];
  // A couple of pixels clear of each line, so the ball never seems to land on it.
  return Math.round(x0 + 2 + ((o0 - off) / (o0 - o1)) * (x1 - x0 - 4));
}

/** How far off a ball passing `x` would be, so the meter counts down with the flight. */
export function offAt(x: number): number {
  if (x <= SHORTEST) return 100;
  const i = KNOTS.findIndex(([, d]) => x <= d);
  if (i < 0) return 0;
  const [o0, x0] = KNOTS[i - 1] as [number, number];
  const [o1, x1] = KNOTS[i] as [number, number];
  return o0 + ((x - x0) / (x1 - x0)) * (o1 - o0);
}

const standTop = (x: number) => Math.round(39 - ((x - STAND) / (WALL - STAND)) * 18);

interface Look {
  sky: [string, string];
  far: string;
  stand: string;
  wall: string;
  fans: string[];
  road: string;
}
const LOOKS: Record<ThemeKey, Look> = {
  hundred: {
    sky: ["#07021a", "#1a0f38"],
    far: "#25164d",
    stand: "#1a0f38",
    wall: "#3a2470",
    fans: ["#ff2bd6", "#22d3ee", "#ffe600", "#7cff6b", "#ffffff"],
    road: "#2b2740",
  },
  village: {
    sky: ["#a9d8f2", "#e6f4fb"],
    far: "#3f7d45",
    stand: "#8fc27c",
    wall: "#2f6b3a",
    fans: ["#e88fb0", "#7fb3e8", "#f2e3a0", "#ffffff", "#c0262d"],
    road: "#79bd67",
  },
  test: {
    sky: ["#8cc8ec", "#dcefff"],
    far: "#6f9a7a",
    stand: "#8b96a1",
    wall: "#a4513f",
    fans: ["#f7f3e6", "#e8d9a8", "#c9d7e8", "#13284f"],
    road: "#77797d",
  },
  oneday: {
    sky: ["#7d6fb8", "#f6c88e"],
    far: "#3d4a63",
    stand: "#3d4a63",
    wall: "#1d2436",
    fans: ["#2f5fd0", "#f0b429", "#ffffff", "#e8703a"],
    road: "#555a66",
  },
};

const HIDDEN = 'opacity="0"';
const g = (name: string, inner: string, attrs = "") => `<g data-f="${name}" ${attrs}>${inner}</g>`;

const person = (x: number, y: number, kit: string, cap: string, skin: string) =>
  px(x, y + 8, 2, 5, kit) +
  px(x + 3, y + 8, 2, 5, kit) +
  px(x, y + 3, 5, 6, kit) +
  px(x + 1, y, 3, 3, skin) +
  px(x + 1, y - 1, 3, 1, cap);

/** Outside the ground: a pond to splash in for Village, a street and a parked car elsewhere. */
function outside(theme: ThemeKey, x: number): string {
  const { wall, road, far } = LOOKS[theme];
  // The verge fills the gap between sky and road, or the pitch shows through.
  let s =
    px(WALL + 3, 38, WORLD - WALL - 3, 4, far) +
    px(WALL, 19, 3, 29, wall) +
    px(WALL + 3, 42, WORLD - WALL - 3, 6, road);
  if (theme === "village") {
    s += px(x - 13, 43, 28, 4, "#4a90c8") + px(x - 10, 44, 6, 1, "#7fb7e0");
    for (const t of [244, 252, 318])
      s += px(t, 30, 8, 8, "#3f7d45") + px(t + 3, 38, 2, 5, "#6b4220");
    return s;
  }
  for (const h of [243, 312]) {
    s += px(h, 26, 14, 16, wall) + px(h + 6, 36, 3, 6, "#222");
    s += px(h + 2, 29, 3, 3, "#ffe9a0") + px(h + 9, 29, 3, 3, "#ffe9a0");
  }
  const paint = THEMES[theme].scene.kit2;
  s += px(x - 8, 38, 17, 5, paint) + px(x - 5, 35, 11, 3, "#cfe3ee") + px(x, 35, 1, 3, paint);
  s += px(x - 6, 43, 3, 2, "#111") + px(x + 4, 43, 3, 2, "#111");
  const lamps = px(x - 10, 39, 2, 2, "#ffb000") + px(x + 9, 39, 2, 2, "#ffb000");
  return s + g("alarm", lamps, HIDDEN);
}

function scoringStrip(): string {
  let s = px(0, 48, WORLD, 7, "#111");
  for (const { mark, from, to } of ZONES) {
    const band = FREE_HIT_BANDS.find((b) => b.mark === mark);
    const label = band ? `${band.runs} · within ${band.within}%` : "0";
    // Outside, the label sits where the ball comes down rather than halfway to the world's end.
    const mid = mark === "ootg" ? (OUTSIDE + FARTHEST) / 2 : (from + to) / 2;
    s += `<g data-zone="${mark}">${px(from, 48, to - from, 7, `var(--t-${mark})`)}${px(from, 48, 1, 7, "#111")}
      <text x="${mid * P}" y="${53 * P}" text-anchor="middle" style="fill:var(--tier-ink)">${label}</text></g>`;
  }
  return s;
}

/** Where the fireworks go off, in scene pixels, and when: clear of the meter and the call. */
const BURSTS: readonly [number, number, number][] = [
  [76, 11, 0],
  [33, 8, 400],
  [58, 7, 800],
  [80, 22, 1200],
];
const BURST_MS = 1000;
const BRIGHT = ["#ffe27a", "#ff7ac0", "#8ff0ff", "#a6ff9e"];
/** Bright sparks vanish against a daytime sky. */
const DEEP = ["#c81e5b", "#6d28d9", "#c2410c", "#1d4ed8"];

/** For an exact guess or one off: each burst is two rings of sparks, moved outwards as it's drawn. */
const fireworks = (theme: ThemeKey, night: boolean) =>
  BURSTS.map((_, i) => {
    const day = !night && (theme === "village" || theme === "test");
    const sparks = `<rect width="${2 * P}" height="${2 * P}"/>`.repeat(20);
    return g(`burst${i}`, sparks, `fill="${(day ? DEEP : BRIGHT)[i]}" ${HIDDEN}`);
  }).join("");

export function flightSvg(
  theme: ThemeKey,
  landX: number,
  mark: BallMark,
  night: boolean,
  hats: boolean,
): string {
  const c = THEMES[theme].scene;
  const l = LOOKS[theme];
  const player = (x: number, y: number, kit: string) =>
    person(x, y, kit, c.helmet, c.skin) + (hats ? santaHat(x, y - 1, 5) : "");
  let sky = px(0, 0, VIEW, 22, l.sky[0]) + px(0, 22, VIEW, 16, l.sky[1]);
  if (night && theme !== "hundred")
    sky += px(0, 0, VIEW, 38, NIGHT_TINT, `opacity="${NIGHT_ALPHA}"`);
  let far = "";
  for (let x = 0; x < 200; x += 9) {
    const h = 5 + ((x * 7) % 5);
    far += px(x, 34 - h, 8, h + 4, l.far);
  }
  let w = px(0, 36, STAND, 12, c.grass);
  for (let x = 0; x < STAND; x += 20) w += px(x, 36, 10, 12, c.stripe);
  w += px(STAND - 3, 40, 1, 8, "#ffffff");
  let fans = "";
  for (let x = STAND; x < WALL; x += 2) w += px(x, standTop(x), 2, 48 - standTop(x), l.stand);
  for (let x = STAND + 1; x < WALL - 2; x += 4)
    fans += crowd(x, standTop(x) - 1, 4, 47 - standTop(x), l.fans, 0.42, x);
  w += g("fans", fans) + outside(theme, mark === "ootg" ? landX : 285);
  w += px(4, 34, 1, 11, "#f1e6c8") + player(8, 32, c.kit);
  w += px(12, 36, 2, 1, c.kit) + g("bat", px(14, 28, 2, 9, "#d9b779"));
  const arms =
    px(43, 31, 1, 4, c.kit2) +
    px(49, 31, 1, 4, c.kit2) +
    px(43, 30, 1, 1, c.skin) +
    px(49, 30, 1, 1, c.skin);
  w += g("cover", player(44, 32, c.kit2) + g("arms", arms, HIDDEN));
  const drops =
    px(-3, -3, 1, 2, "#fff") +
    px(0, -6, 1, 3, "#fff") +
    px(3, -4, 1, 2, "#fff") +
    px(-5, -1, 1, 1, "#fff") +
    px(5, -2, 1, 1, "#fff");
  w += g("splash", drops, HIDDEN) + scoringStrip();
  w += g(
    "ball",
    `<rect x="-4" y="-4" width="8" height="8" fill="${c.ball}" stroke="#111" stroke-opacity=".35"/>`,
  );
  return `<svg viewBox="0 0 ${VIEW * P} 220" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" role="img" aria-label="Where the ball went">${sky}${fireworks(theme, night)}${g("far", far)}${g("world", w)}</svg>`;
}

/** From the guess to the cut away from the pitch, while the batter swings. */
const CUT_MS = 800;
const WIPE_MS = 450;
/** How long the ball sits on the bat after the cut. */
const HOLD_MS = 250;
/** From landing to the result, for the call to be read. */
const CALL_MS = 650;
/** How long the crowd and car alarm carry on behind the result. */
const AFTER_MS = 2600;

export interface FlightOptions {
  theme: ThemeKey;
  night: boolean;
  hats: boolean;
  mark: BallMark;
  guess: number;
  answer: number;
  /** 0 at the bat to 1 on landing, for the answer's reels. */
  onProgress?: (t: number, ms: number) => void;
  onStrike?: () => void;
  onLand?: () => void;
}

/** Plays the flight over the pitch scene it's given. */
export class Flight {
  private raf = 0;
  private readonly timers: number[] = [];
  private from: number | null = null;
  private landed = false;
  private skipped = false;
  /** Showing only the last frame, with nothing moving. */
  private held = false;
  private readonly off: number;
  private readonly landX: number;
  private readonly perfect: boolean;
  private readonly dur: number;
  private readonly el: HTMLElement;
  private readonly meter: HTMLElement;
  private finish: () => void = () => {};

  constructor(
    private readonly scene: HTMLElement,
    private readonly opts: FlightOptions,
  ) {
    this.off = percentOff(opts.guess, opts.answer);
    this.landX = landsAt(this.off);
    this.perfect = bullseye(opts.guess, opts.answer) !== null;
    this.dur = 900 + this.landX * 4.6;
    this.el = document.createElement("div");
    this.el.className = "flight";
    this.el.innerHTML = flightSvg(opts.theme, this.landX, opts.mark, opts.night, opts.hats);
    this.meter = document.createElement("div");
    this.meter.className = "meter";
    this.meter.setAttribute("aria-hidden", "true");
    this.meter.innerHTML = 'Off by<b class="off"></b>';
  }

  /** Resolves once the ball is down and the call has been read. */
  play(): Promise<void> {
    const wipe = document.createElement("div");
    wipe.className = "wipe";
    wipe.innerHTML = `<svg viewBox="0 0 360 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${wipeSvg(this.opts.theme)}</svg>`;
    this.scene.append(wipe);
    for (const block of wipe.querySelectorAll<SVGElement>("[data-w]")) {
      const keys = wipeKeys(Number(block.dataset.w));
      const at = (i: number) => (keys[i]?.[0] ?? 0) - WIPE_IN + WIPE_MS;
      this.later(() => block.setAttribute("opacity", "1"), at(1));
      this.later(() => block.setAttribute("opacity", "0"), at(3));
    }
    return new Promise((resolve) => {
      this.finish = resolve;
      this.later(() => {
        this.show();
        this.opts.onStrike?.();
        this.from = performance.now() + (this.skipped ? -this.dur : HOLD_MS);
        this.loop();
      }, CUT_MS);
    });
  }

  /** The last frame with nothing moving: reduced motion, and a result seen again later. */
  still(): void {
    this.held = true;
    this.show();
    this.draw(this.dur + AFTER_MS);
    this.markLanding();
  }

  /** A tap brings the ball straight down. */
  skip(): void {
    if (this.landed) return;
    // Tapped before the cut: it comes down as soon as the ground is in view.
    this.skipped = true;
    if (this.from !== null) this.from = performance.now() - this.dur;
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    for (const t of this.timers) window.clearTimeout(t);
    this.finish();
  }

  private later(fn: () => void, ms: number) {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private show() {
    this.scene.append(this.el, this.meter);
  }

  private markLanding() {
    this.landed = true;
    for (const z of this.el.querySelectorAll<SVGGElement>("[data-zone]"))
      z.setAttribute("opacity", z.dataset.zone === this.opts.mark ? "1" : ".35");
  }

  private loop() {
    const ms = Math.max(0, performance.now() - (this.from ?? 0));
    this.draw(ms);
    if (ms >= this.dur && !this.landed) {
      this.markLanding();
      this.opts.onLand?.();
      this.later(this.finish, CALL_MS);
    }
    if (ms < this.dur + AFTER_MS) this.raf = requestAnimationFrame(() => this.loop());
  }

  private part(name: string): SVGGElement | null {
    return this.el.querySelector(`[data-f="${name}"]`);
  }

  private move(name: string, x: number, y: number) {
    // Whole pixels only, like the sprites.
    this.part(name)?.setAttribute(
      "transform",
      `translate(${Math.round(x) * P} ${Math.round(y) * P})`,
    );
  }

  private visible(name: string, on: boolean) {
    this.part(name)?.setAttribute("opacity", on ? "1" : "0");
  }

  private ballAt(t: number, after: number): [number, number] {
    const { mark, theme } = this.opts;
    const village = theme === "village";
    const landX = this.landX;
    const landY =
      mark === "six"
        ? standTop(landX)
        : mark === "out"
          ? 30
          : mark === "ootg"
            ? village
              ? 43
              : 35
            : GROUND;
    if (after <= 0) {
      // A flat-topped arc for the biggest hits, so they clear the stand instead of cutting through.
      const height = mark === "out" ? 13 : mark === "ootg" ? 33 : 12 + landX * 0.1;
      const curve = mark === "ootg" ? 5 : 2;
      const x = BAT_X + 2 + (landX - BAT_X - 2) * t;
      return [x, 33 + (landY - 33) * t - height * (1 - Math.abs(2 * t - 1) ** curve)];
    }
    if (mark === "ootg") {
      // Under the water (but in sight if that's the only frame), or one bounce on the car roof.
      if (village) return [landX, this.held ? 41 : WORLD];
      return [landX, landY - Math.sin(Math.min(1, after / 600) * Math.PI) * 10];
    }
    const zone = ZONES.find((z) => z.mark === mark);
    // A four bounces on to the rope; nothing else may roll into the next band.
    const roll =
      mark === "four"
        ? STAND - 1 - landX
        : mark === "single" || mark === "two"
          ? Math.max(0, Math.min(8, (zone?.to ?? landX) - 3 - landX))
          : 0;
    const u = Math.min(1, after / 500);
    return [landX + roll * u, landY - (roll ? 24 * u * (1 - u) : 0)];
  }

  private drawFireworks(after: number) {
    for (const [i, [x, y, start]] of BURSTS.entries()) {
      // Held still, they're all shown part-way out.
      const u = this.held ? 0.5 + i * 0.1 : (after - start) / BURST_MS;
      const burst = this.part(`burst${i}`);
      const lit = after > 0 && u > 0 && u < 1;
      burst?.setAttribute("opacity", lit ? "1" : "0");
      if (!burst || !lit) continue;
      for (const [k, spark] of [...burst.children].entries()) {
        const angle = (k / burst.children.length) * Math.PI * 2;
        const r = (k % 2 ? 6 : 12) * (1 - (1 - u) ** 2);
        spark.setAttribute("x", `${Math.round(x + Math.cos(angle) * r) * P}`);
        // Sparks droop as they burn out.
        spark.setAttribute("y", `${Math.round(y + Math.sin(angle) * r + 3 * u * u) * P}`);
      }
    }
  }

  private draw(ms: number) {
    const { mark, theme } = this.opts;
    const t = Math.min(1, ms / this.dur);
    const after = ms - this.dur;
    const [x, y] = this.ballAt(t, after);
    this.move("ball", x, y);
    const cam = Math.max(0, Math.min(WORLD - VIEW, Math.round(x) - 42));
    this.move("world", -cam, 0);
    this.move("far", -cam * 0.3, 0);
    const swing = ms < 130 ? 0 : ms < 260 ? 60 : 110;
    this.part("bat")?.setAttribute("transform", `rotate(${swing} ${14 * P} ${37 * P})`);
    // Extra cover runs in to take the catch, or leaps as it sails over.
    const near = Math.abs(x - 46) < 9;
    if (mark === "out") this.move("cover", (this.landX - 46) * Math.min(1, t * 1.15), 0);
    else this.move("cover", 0, near ? -4 : 0);
    this.visible("arms", mark === "out" ? t > 0.7 : near);
    // Under three flashes a second, the WCAG limit.
    const beat = after > 0 && Math.floor(after / 180) % 2 === 1;
    if (mark === "four" || mark === "six" || mark === "ootg") this.move("fans", 0, beat ? -1 : 0);
    if (mark === "ootg") {
      if (theme === "village") this.move("splash", this.landX, 43);
      this.visible("splash", theme === "village" && (this.held || (after > 0 && after < 500)));
      this.visible("alarm", beat);
    }
    if (this.perfect) this.drawFireworks(after);
    const shown = t === 1 ? this.off : Math.max(Math.min(this.off, 100), offAt(x));
    const reading = this.meter.querySelector(".off");
    if (reading) reading.textContent = percentText(shown);
    this.opts.onProgress?.(t, ms);
  }
}
