import { IDLE_MS, IdleCycle, type IdleKind } from "../engine/idle";
import type { ThemeKey } from "../storage";
import { type Key, landingFrames } from "./landing";
import { P } from "./pixels";
import { THEMES } from "./themes";

/** Pixel art as rows of characters, each a colour from the legend; "." is see-through. */
export function art(rows: readonly string[], legend: Record<string, string>): string {
  let s = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x] as string;
      let end = x + 1;
      while (row[end] === ch) end++;
      const fill = legend[ch];
      if (ch !== "." && fill)
        s += `<rect x="${x * P}" y="${y * P}" width="${(end - x) * P}" height="${P}" fill="${fill}"/>`;
      x = end;
    }
  });
  return s;
}

/** A sprite: a still part, and poses shown one at a time (see poseKeys). */
interface Sprite {
  w: number;
  h: number;
  base?: string;
  poses: Record<string, string>;
}

function spriteSvg({ w, h, base = "", poses }: Sprite): string {
  const gs = Object.entries(poses)
    .map(([name, s]) => `<g data-pose="${name}" opacity="0">${s}</g>`)
    .join("");
  return `<svg width="${w * P}" height="${h * P}" viewBox="0 0 ${w * P} ${h * P}" shape-rendering="crispEdges">${base}${gs}</svg>`;
}

/** Each theme's colours for the sprites, picked to show up on its home screen's background. */
interface Look {
  shirt: string;
  cap: string;
  crowd: string[];
  ball: string;
  seam: string;
}

const LOOKS: Record<ThemeKey, Omit<Look, "ball" | "seam">> = {
  hundred: {
    shirt: "#22d3ee",
    cap: "#ff2bd6",
    crowd: ["#ff2bd6", "#22d3ee", "#ffe600", "#7cff6b"],
  },
  village: {
    shirt: "#2f6b45",
    cap: "#a4483d",
    crowd: ["#2f6b45", "#a4483d", "#e9b949", "#6b8fc7"],
  },
  test: { shirt: "#13284f", cap: "#7a5e2e", crowd: ["#13284f", "#a4513f", "#7a5e2e", "#4f7a5a"] },
  oneday: { shirt: "#f0b429", cap: "#ffffff", crowd: ["#f0b429", "#ffffff", "#e8703a", "#5fcf7e"] },
};

export function lookOf(theme: ThemeKey): Look {
  const ball = THEMES[theme].scene.ball;
  return { ...LOOKS[theme], ball, seam: ball === "#ffffff" ? "#9aa1ab" : "#f3e6cf" };
}

/** Where things are and what they look like, in CSS pixels of the viewport. */
export interface Stage<H = unknown> {
  w: number;
  h: number;
  look: Look;
  /** Adds a sprite, tracked by `keys` (its transform over time, from 0ms). */
  add(sprite: Sprite, keys: Key[]): H;
  /** Switches the sprite's poses at the given times. */
  pose(sprite: H, seq: [number, string][], end: number): void;
}

const at = (x: number, y: number): Key[1] => ({
  transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`,
});

/** Flips between poses every `every` ms from t0 to t1. */
function flick(t0: number, t1: number, names: string[], every: number): [number, string][] {
  const out: [number, string][] = [];
  for (let t = t0, i = 0; t < t1; t += every, i++) out.push([t, names[i % names.length] as string]);
  return out;
}

/** A bounce from one point to another, `lift` pixels high, as `n` steps. */
function hop(
  t0: number,
  t1: number,
  [x0, y0]: [number, number],
  [x1, y1]: [number, number],
  lift: number,
  n: number,
): Key[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    return [
      t0 + (t1 - t0) * u,
      at(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - lift * 4 * u * (1 - u)),
    ];
  });
}

/** Opacity keys for each pose, so exactly one shows at a time. */
export function poseKeys(names: string[], seq: [number, string][], end: number) {
  return Object.fromEntries(
    names.map((name) => {
      const keys: Key[] = [];
      let prev: number | null = null;
      for (const [t, on] of seq) {
        const v = on === name ? 1 : 0;
        if (prev !== null) keys.push([t, { opacity: prev }]);
        keys.push([t, { opacity: v }]);
        prev = v;
      }
      keys.push([end, { opacity: prev ?? 0 }]);
      return [name, keys];
    }),
  ) as Record<string, Key[]>;
}

const PIGEON = { g: "#8d96a6", d: "#646c7d", n: "#4f8a7a", o: "#e0875a", k: "#1a1a1a" };
const PIGEON_POSES = {
  up: [".....dd....", "....ddd....", ".nn.dd.....", "onkgggggd..", "..gggggdddd"],
  down: [
    "...........",
    "...........",
    ".nn........",
    "onkgggggd..",
    "..gggdddddd",
    "....ddd....",
    ".....dd....",
  ],
  stand: [
    "...........",
    ".nn........",
    "onkn.......",
    ".nng.......",
    "..ggggggd..",
    "..gdddddddd",
    "....o.o....",
  ],
  peck: [
    "...........",
    "...........",
    "...........",
    "..ggggggd..",
    ".ngdddddddd",
    "nkn.ggggg..",
    "o...o.o....",
  ],
};

function pigeons<H>(s: Stage<H>): number {
  const sprite: Sprite = {
    w: 11,
    h: 7,
    poses: Object.fromEntries(
      Object.entries(PIGEON_POSES).map(([k, rows]) => [k, art(rows, PIGEON)]),
    ),
  };
  const ground = s.h - 12 - sprite.h * P;
  let end = 0;
  for (const i of [0, 1, 2]) {
    const d = i * 150;
    const land: [number, number] = [s.w / 2 - 60 + i * 40, ground - (i % 2) * 6];
    const el = s.add(sprite, [
      [d, at(s.w + 20 + i * 30, s.h * 0.35 + i * 18)],
      ...hop(d, d + 900, [s.w + 20 + i * 30, s.h * 0.35 + i * 18], land, -40, 6).slice(1),
      [d + 2000, at(...land)],
      [d + 2900, at(-80, s.h * 0.15 + i * 24)],
    ]);
    end = d + 2900;
    s.pose(
      el,
      [
        ...flick(0, d + 900, ["up", "down"], 120),
        ...flick(d + 900, d + 2000, i === 1 ? ["peck", "stand"] : ["stand", "peck"], 270),
        ...flick(d + 2000, d + 2900, ["up", "down"], 120),
      ],
      end,
    );
  }
  return end;
}

const GROUNDSMAN = [
  ".ccc..............",
  ".ccccc............",
  ".sks..............",
  ".sss..............",
  "hhhh..............",
  "hhhhsx............",
  "hhhh..xx..........",
  "hhhh....x...RRR...",
  "........xx.RRRRR..",
  "..........xRRRRRR.",
  "..........RRRxRRR.",
  "..........RRRRRRR.",
  "...........RRRRR..",
  "............RRR...",
];
const GROUNDSMAN_LEGS = {
  stride: [".tt.", ".tt.", "t..t", "t...t", "t...t", "bb..bb"],
  together: [".tt.", ".tt.", ".tt.", ".tt.", ".tt.", ".bbb"],
};
// A light streak on the drum, a step round each frame, so it reads as rolling.
const DRUM_SHINE = {
  a: ["", "............L", "...........L", "...........L"],
  b: ["", "", "", "", "...............L", "..............L", "..............L"],
};

function roller<H>(s: Stage<H>): number {
  const legend = {
    c: s.look.cap,
    s: "#e0b48c",
    k: "#2b2a26",
    h: s.look.shirt,
    x: "#5f6670",
    R: "#9aa1ab",
    L: "#dfe3e8",
    t: "#6f7480",
    b: "#3a332c",
  };
  const pad = (rows: string[], top: number) => [...Array<string>(top).fill(""), ...rows];
  const poses = {
    "a-stride": art(pad(GROUNDSMAN_LEGS.stride, 8), legend) + art(pad(DRUM_SHINE.a, 7), legend),
    "b-together": art(pad(GROUNDSMAN_LEGS.together, 8), legend) + art(pad(DRUM_SHINE.b, 7), legend),
  };
  const sprite: Sprite = { w: 18, h: 14, base: art(GROUNDSMAN, legend), poses };
  const y = s.h - 10 - sprite.h * P;
  const end = Math.min(4000, Math.max(2800, s.w * 8));
  const el = s.add(sprite, [
    [0, at(-sprite.w * P - 10, y)],
    [end, at(s.w + 10, y)],
  ]);
  s.pose(el, flick(0, end, ["a-stride", "b-together"], 180), end);
  return end;
}

const BALL = [".BBBB.", "BBBBBB", "BBBBBB", "BBBBBD", "BBBBDD", ".BDDD."];
const SEAMS = {
  s1: ["..S...", "..S...", "..S...", "..S...", "..S...", "..S..."],
  s2: ["S.....", ".S....", "..S...", "...S..", "....S.", ".....S"],
  s3: ["......", "......", "SSSSSS", "......", "......", "......"],
  s4: [".....S", "....S.", "...S..", "..S...", ".S....", "S....."],
};

function ball<H>(s: Stage<H>): number {
  const legend = { B: s.look.ball, D: "rgba(0,0,0,.22)", S: s.look.seam };
  const sprite: Sprite = {
    w: 6,
    h: 6,
    base: art(BALL, legend),
    poses: Object.fromEntries(Object.entries(SEAMS).map(([k, rows]) => [k, art(rows, legend)])),
  };
  const g = s.h - 12 - sprite.h * P;
  const p = (fx: number, y = g): [number, number] => [s.w * fx, y];
  const keys = [
    ...hop(0, 600, [s.w + 10, s.h * 0.3], p(0.72), 30, 6),
    ...hop(600, 1150, p(0.72), p(0.46), 90, 6).slice(1),
    ...hop(1150, 1550, p(0.46), p(0.3), 34, 4).slice(1),
    ...hop(1550, 1800, p(0.3), p(0.2), 10, 3).slice(1),
    [2800, at(-40, g)] as Key,
  ];
  const el = s.add(sprite, keys);
  s.pose(el, flick(0, 2800, ["s1", "s4", "s3", "s2"], 90), 2800);
  return 2800;
}

const FAN = [
  "s.....s",
  "c.HHH.c",
  "c.sss.c",
  "ccsssc.",
  ".ccccc.",
  ".ccccc.",
  ".ccccc.",
  ".ccccc.",
];
const HAIR = ["#3b2a1e", "#d9b25a", "#7a4a2a", "#1d1d1d", "#b5b0a8"];
const SKIN = ["#e5b993", "#c99a76", "#8d5a3b", "#f0c9a6"];

function wave<H>(s: Stage<H>): number {
  const gap = 32;
  const n = Math.ceil(s.w / gap);
  const across = Math.min(2200, 1200 + n * 25);
  const hidden = s.h + 2;
  const up = s.h - FAN.length * P + 2;
  for (let i = 0; i < n; i++) {
    const legend = {
      s: SKIN[(i * 3) % SKIN.length] as string,
      H: HAIR[(i * 7) % HAIR.length] as string,
      c: s.look.crowd[i % s.look.crowd.length] as string,
    };
    const d = (i / n) * across;
    const x = i * gap + 2;
    s.add({ w: 7, h: 8, base: art(FAN, legend), poses: {} }, [
      [d, at(x, hidden)],
      [d + 180, at(x, up)],
      [d + 270, at(x, up - 6)],
      [d + 450, at(x, up)],
      [d + 630, at(x, hidden)],
    ]);
  }
  return across + 630;
}

const DOG = { b: "#a8703c", w: "#e2c9a0", e: "#3a2618", k: "#1a1a1a" };
const DOG_POSES = {
  run1: [
    "..........e..",
    "b........bbb.",
    ".b.......bkbe",
    "..bwwbbbbbbb.",
    "..wwwwbbbbw..",
    "..wwwwwwwww..",
    ".w.........w.",
    "w...........w",
  ],
  run2: [
    "..........e..",
    "b........bbb.",
    ".b.......bkbe",
    "..bwwbbbbbbb.",
    "..wwwwbbbbw..",
    "..wwwwwwwww..",
    "....ww..ww...",
    "....w....w...",
  ],
  sniff1: [
    ".............",
    "b............",
    ".b...........",
    "..bwwbbbbbb..",
    "..wwwwbbbbbbb",
    "..wwwwwwwwbkb",
    "..w.w...w.bbe",
    "..w.w...w....",
  ],
  sniff2: [
    ".............",
    ".b...........",
    ".b...........",
    "..bwwbbbbbb..",
    "..wwwwbbbbbbb",
    "..wwwwwwwwbkb",
    "..w.w...w.bbe",
    "..w.w...w....",
  ],
};

function dog<H>(s: Stage<H>): number {
  const sprite: Sprite = {
    w: 13,
    h: 8,
    poses: Object.fromEntries(Object.entries(DOG_POSES).map(([k, rows]) => [k, art(rows, DOG)])),
  };
  const y = s.h - 12 - sprite.h * P;
  const mid = s.w / 2 - (sprite.w * P) / 2;
  const el = s.add(sprite, [
    [0, at(-sprite.w * P - 10, y)],
    [1000, at(mid, y)],
    [2100, at(mid, y)],
    [2800, at(s.w + 10, y)],
  ]);
  s.pose(
    el,
    [
      ...flick(0, 1000, ["run1", "run2"], 90),
      ...flick(1000, 2100, ["sniff1", "sniff2"], 180),
      ...flick(2100, 2800, ["run1", "run2"], 90),
    ],
    2800,
  );
  return 2800;
}

/** Each scene adds its sprites to the stage and returns how long it runs, in ms. */
export const IDLE_SCENES: Record<IdleKind, <H>(s: Stage<H>) => number> = {
  pigeons,
  roller,
  ball,
  wave,
  dog,
};

/** Builds a scene on a stage that just records what it's asked to do, for tests. */
export function dryRun(kind: IdleKind, theme: ThemeKey, w = 390, h = 780) {
  type Drawn = { svg: string; keys: Key[]; poses: Record<string, Key[]> };
  const sprites: Drawn[] = [];
  const stage: Stage<Drawn> = {
    w,
    h,
    look: lookOf(theme),
    add(sprite, keys) {
      const drawn = { svg: spriteSvg(sprite), keys, poses: {} };
      sprites.push(drawn);
      return drawn;
    },
    pose(drawn, seq, end) {
      drawn.poses = poseKeys([...new Set(seq.map(([, n]) => n))], seq, end);
    },
  };
  const ms = IDLE_SCENES[kind](stage);
  return { ms, sprites };
}

/**
 * After half a minute on the home screen, a little scene crosses it, then another half a minute
 * later, and so on. Leaving home, or the tab going to the background, starts the wait again.
 */
export class HomeIdle {
  private timer = 0;
  private overlay: HTMLElement | null = null;
  /** Bumped by stop(), so a scene that was playing doesn't start the next wait. */
  private gen = 0;
  private readonly cycle = new IdleCycle();

  constructor(
    private readonly theme: () => ThemeKey,
    /** The home screen is showing, in front, with nothing over it. */
    private readonly onHome: () => boolean,
  ) {}

  /** Starts the wait, unless it's already counting or a scene is playing. */
  start(): void {
    if (this.timer || this.overlay) return;
    // Read each time: the setting can change with the page open.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    this.timer = window.setTimeout(() => void this.fire(), IDLE_MS);
  }

  stop(): void {
    this.gen += 1;
    window.clearTimeout(this.timer);
    this.timer = 0;
    if (this.overlay) {
      for (const a of this.overlay.getAnimations({ subtree: true })) a.cancel();
      this.overlay.remove();
      this.overlay = null;
    }
  }

  private async fire() {
    this.timer = 0;
    if (!this.onHome()) return;
    const gen = this.gen;
    await this.play(this.cycle.next());
    if (gen === this.gen) this.start();
  }

  private async play(kind: IdleKind) {
    const gen = this.gen;
    const overlay = document.createElement("div");
    overlay.className = "idle";
    overlay.dataset.idle = kind;
    overlay.setAttribute("aria-hidden", "true");
    document.body.append(overlay);
    this.overlay = overlay;
    const runs: Promise<unknown>[] = [];
    const track = (el: Element, keys: Key[]) => {
      const { frames, delay, duration } = landingFrames(keys);
      const a = el.animate(frames, { delay, duration, easing: "linear", fill: "both" });
      runs.push(a.finished);
    };
    const stage: Stage<Element> = {
      w: window.innerWidth,
      h: window.innerHeight,
      look: lookOf(this.theme()),
      add(sprite, keys) {
        overlay.insertAdjacentHTML("beforeend", spriteSvg(sprite));
        const el = overlay.lastElementChild as Element;
        track(el, keys);
        return el;
      },
      pose(el, seq, end) {
        const names = [...new Set(seq.map(([, n]) => n))];
        const keys = poseKeys(names, seq, end);
        for (const name of names) {
          const g = el.querySelector(`[data-pose="${name}"]`);
          if (g) track(g, keys[name] as Key[]);
        }
      },
    };
    IDLE_SCENES[kind](stage);
    await Promise.all(runs).catch(() => undefined);
    if (gen !== this.gen) return;
    overlay.remove();
    this.overlay = null;
  }
}
