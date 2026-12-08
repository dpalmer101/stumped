import { FREEZE_MS, isWinter } from "../engine/freeze";

/** How long the frost takes to creep in from the edges. */
const FORM_MS = 4500;
/** From the tap to the shards starting to fall, while the cracks spread. */
const CRACK_MS = 120;
/** The longest a fall can take, delay included, plus slack. */
const FALL_MS = 1800;

type Pt = [number, number];
interface Seg {
  a: Pt;
  b: Pt;
  /** When it appears, in ms from the start of the freeze. */
  t: number;
  depth: number;
}

/**
 * Feathery frost growing in from the edges, like ice on a window: each stem curves gently and puts
 * out side branches at about 60°, as ice does, shorter towards its tip, and they put out twigs.
 */
export function frostSegments(w: number, h: number, rand: () => number): Seg[] {
  const segs: Seg[] = [];
  const short = Math.min(w, h);
  const speed = (short * 0.5) / (FORM_MS * 0.75);
  const grow = (from: Pt, angle: number, len: number, depth: number, t0: number) => {
    let [x, y] = from;
    let a = angle;
    let t = t0;
    const bend = (rand() - 0.5) * (depth === 0 ? 0.03 : 0.06);
    const step = [4, 3, 2.5][depth] as number;
    const every = [3, 2, 99][depth] as number;
    let side = rand() < 0.5 ? 1 : -1;
    for (let i = 0, run = 0; run < len; i++, run += step) {
      a += bend + (rand() - 0.5) * 0.06;
      const nx = x + Math.cos(a) * step;
      const ny = y + Math.sin(a) * step;
      t += step / speed;
      segs.push({ a: [x, y], b: [nx, ny], t, depth });
      [x, y] = [nx, ny];
      if (i > 0 && i % every === 0 && depth < 2) {
        const left = (len - run) * (depth === 0 ? 0.32 : 0.4) * (0.7 + rand() * 0.5);
        if (left > 3) grow([x, y], a + (side * Math.PI) / 3, left, depth + 1, t);
        side = -side;
      }
    }
  };
  const edge = (n: number, at: (u: number) => Pt, inward: number) => {
    for (let i = 0; i < n; i++) {
      const u = (i + rand()) / n;
      // Longer fronds near the corners, where frost gathers first.
      const corner = 1 - Math.min(u, 1 - u) * 2;
      const len = short * (0.1 + rand() * 0.2 + corner * corner * 0.25);
      grow(at(u), inward + (rand() - 0.5) * 1.3, len, 0, rand() * 900);
    }
  };
  const gap = 48;
  edge(Math.ceil(w / gap), (u) => [u * w, -2], Math.PI / 2);
  edge(Math.ceil(w / gap), (u) => [u * w, h + 2], -Math.PI / 2);
  edge(Math.ceil(h / gap), (u) => [-2, u * h], 0);
  edge(Math.ceil(h / gap), (u) => [w + 2, u * h], Math.PI);
  return segs.sort((p, q) => p.t - q.t);
}

const WIDTH = [1.6, 1, 0.7];
const ALPHA = [0.8, 0.6, 0.45];

function drawSegs(ctx: CanvasRenderingContext2D, segs: Seg[]) {
  for (let d = 0; d < WIDTH.length; d++) {
    ctx.beginPath();
    for (const s of segs) {
      if (s.depth !== d) continue;
      ctx.moveTo(...s.a);
      ctx.lineTo(...s.b);
    }
    ctx.lineWidth = WIDTH[d] as number;
    ctx.strokeStyle = `rgba(255,255,255,${ALPHA[d]})`;
    ctx.stroke();
  }
}

/** Points where the cracks meet: rings of points round the tap, one per crack. */
export function crackMesh(tap: Pt, w: number, h: number, rand: () => number): Pt[][] {
  const n = 11 + Math.floor(rand() * 4);
  const angles = Array.from({ length: n }, (_, i) => ((i + 0.2 + rand() * 0.6) / n) * Math.PI * 2);
  const far = Math.max(
    ...[
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ].map(([x, y]) => Math.hypot((x as number) - tap[0], (y as number) - tap[1])),
  );
  const rings = [0, 34, 95, 190, 330, far * 1.15];
  return angles.map((a) =>
    rings.map((r, j) => {
      if (j === 0) return tap;
      const rr = j === rings.length - 1 ? r : r * (0.6 + rand() * 0.8);
      const aa = a + (rand() - 0.5) * 0.4;
      return [tap[0] + Math.cos(aa) * rr, tap[1] + Math.sin(aa) * rr] as Pt;
    }),
  );
}

/** Each shard: four corners of the mesh, between two cracks and two rings. */
export function shards(mesh: Pt[][]): Pt[][] {
  const out: Pt[][] = [];
  const rings = mesh[0]?.length ?? 0;
  for (let i = 0; i < mesh.length; i++) {
    const a = mesh[i] as Pt[];
    const b = mesh[(i + 1) % mesh.length] as Pt[];
    for (let j = 0; j + 1 < rings; j++) {
      out.push([a[j] as Pt, b[j] as Pt, b[j + 1] as Pt, a[j + 1] as Pt]);
    }
  }
  return out;
}

/** Draws the cracks out to ring `reach`: every spoke, and the ring cracks that show. */
function strokeCracks(
  ctx: CanvasRenderingContext2D,
  mesh: Pt[][],
  shown: boolean[][],
  reach: number,
) {
  ctx.beginPath();
  for (let i = 0; i < mesh.length; i++) {
    const spoke = mesh[i] as Pt[];
    const next = mesh[(i + 1) % mesh.length] as Pt[];
    ctx.moveTo(...(spoke[0] as Pt));
    for (let j = 1; j <= reach && j < spoke.length; j++) ctx.lineTo(...(spoke[j] as Pt));
    for (let j = 1; j < reach && j < spoke.length; j++) {
      if (!shown[i]?.[j]) continue;
      ctx.moveTo(...(spoke[j] as Pt));
      ctx.lineTo(...(next[j] as Pt));
    }
  }
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(40,70,100,.35)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.95)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

export interface FreezeHooks {
  /** Not during a live ball, say. */
  canFreeze(): boolean;
  onFreeze(): void;
  /** The tap that breaks the ice, for its sound. */
  onSmash(): void;
  onThaw(): void;
}

/**
 * In winter, any screen left alone for a minute frosts over; a tap smashes the ice. `anyDate` freezes
 * outside winter too, for testing.
 */
export class WinterFreeze {
  private timer = 0;
  private el: HTMLElement | null = null;
  private smashing = false;
  private raf = 0;
  /** Focus before the freeze, given back after it. */
  private focus: HTMLElement | null = null;

  constructor(
    private readonly hooks: FreezeHooks,
    private readonly anyDate = false,
  ) {
    const poke = () => this.poke();
    for (const type of ["pointerdown", "keydown", "wheel", "touchstart"])
      document.addEventListener(type, poke, { capture: true, passive: true });
    document.addEventListener("scroll", poke, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.poke();
      else window.clearTimeout(this.timer);
    });
    this.poke();
  }

  get frozen(): boolean {
    return !!this.el;
  }

  private get on(): boolean {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return this.anyDate || isWinter(new Date());
  }

  /** Something happened: the minute starts again. */
  private poke() {
    window.clearTimeout(this.timer);
    if (this.el || !this.on || document.visibilityState !== "visible") return;
    this.timer = window.setTimeout(() => this.fire(), FREEZE_MS);
  }

  private fire() {
    if (this.hooks.canFreeze()) this.freeze();
    else this.poke();
  }

  private freeze() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const el = document.createElement("div");
    el.className = "freeze";
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", "The screen has frozen over. Tap to break the ice");
    el.innerHTML = `<div class="veil"></div><canvas class="crystals"></canvas><canvas class="cracks"></canvas>`;
    // Breakable from the start, whatever happens to the frost below.
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      void this.smash([e.clientX, e.clientY]);
    });
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Escape") return;
      e.preventDefault();
      // Escape would also close a sheet under the ice.
      e.stopPropagation();
      void this.smash([w / 2, h / 2]);
    });
    this.focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.append(el);
    this.el = el;
    this.hooks.onFreeze();
    el.focus({ preventScroll: true });

    const veil = el.querySelector<HTMLElement>(".veil") as HTMLElement;
    const [crystals, cracks] = [...el.querySelectorAll("canvas")] as HTMLCanvasElement[];
    for (const c of [crystals, cracks] as HTMLCanvasElement[]) {
      c.width = w * dpr;
      c.height = h * dpr;
    }
    // iOS refuses new canvases past its memory limit: the frost is just the veil then.
    const ctx = crystals?.getContext("2d");
    if (!ctx) {
      veil.style.opacity = "1";
      veil.style.setProperty("--hole", "15%");
      return;
    }
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    // A cool edge so the white crystals still show on the light formats' cream and white.
    ctx.shadowColor = "rgba(60,105,150,.6)";
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 0.5;
    const segs = frostSegments(w, h, Math.random);
    const start = performance.now();
    let drawn = 0;
    const frame = (now: number) => {
      if (this.el !== el || this.smashing) return;
      const t = now - start;
      let end = drawn;
      while (end < segs.length && (segs[end] as Seg).t <= t) end++;
      drawSegs(ctx, segs.slice(drawn, end));
      drawn = end;
      const u = Math.min(1, t / FORM_MS);
      const eased = 1 - (1 - u) ** 2;
      veil.style.opacity = String(Math.min(1, u * 2.5));
      // The clear middle shrinks as the frost closes in, but never quite goes.
      veil.style.setProperty("--hole", `${Math.round(110 - eased * 95)}%`);
      if (drawn < segs.length || u < 1) this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private async smash(tap: Pt) {
    const el = this.el;
    if (!el || this.smashing) return;
    this.smashing = true;
    cancelAnimationFrame(this.raf);
    try {
      this.hooks.onSmash();
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const mesh = crackMesh(tap, w, h, Math.random);
      // Glass breaks mostly along the spokes; only some of the rings show.
      const shown = mesh.map((spoke) => spoke.map(() => Math.random() < 0.55));
      // The shards' picture is made while the cracks spread, so they can fall the moment the
      // cracks are done: encoding it can take a noticeable beat on a phone.
      const picture = this.picture(el, mesh, shown, w, h, dpr);
      const ctx = el.querySelector<HTMLCanvasElement>(".cracks")?.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await this.spreadCracks(ctx, mesh, shown);
      }
      const url = await picture;
      if (this.el !== el) return;
      const fallen = url ? this.shatter(url, mesh, w, h) : Promise.resolve();
      el.remove();
      // The page stays locked until the last shard is gone.
      await fallen;
    } catch {
      // Whatever went wrong, the page mustn't stay locked.
    } finally {
      if (this.el === el) this.thaw();
    }
  }

  /** Clears the ice and any shards at once, and gives the page back. */
  thaw(): void {
    if (!this.el) return;
    cancelAnimationFrame(this.raf);
    this.el.remove();
    for (const layer of document.querySelectorAll(".shards")) layer.remove();
    this.el = null;
    this.smashing = false;
    this.hooks.onThaw();
    if (this.focus?.isConnected) this.focus.focus({ preventScroll: true });
    this.focus = null;
    this.poke();
  }

  /** Cracks race out from the tap: along each spoke, then round the rings. */
  private spreadCracks(ctx: CanvasRenderingContext2D, mesh: Pt[][], shown: boolean[][]) {
    const rings = mesh[0]?.length ?? 0;
    return new Promise<void>((done) => {
      const start = performance.now();
      const frame = (now: number) => {
        const u = Math.min(1, (now - start) / CRACK_MS);
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        strokeCracks(ctx, mesh, shown, Math.ceil(u * (rings - 1)));
        if (u < 1) requestAnimationFrame(frame);
        else done();
      };
      requestAnimationFrame(frame);
    });
  }

  /** The frost and its finished cracks as one image, for the shards; resolves to its URL. */
  private async picture(
    el: HTMLElement,
    mesh: Pt[][],
    shown: boolean[][],
    w: number,
    h: number,
    dpr: number,
  ): Promise<string | null> {
    const snap = document.createElement("canvas");
    snap.width = w * dpr;
    snap.height = h * dpr;
    const ctx = snap.getContext("2d");
    if (!ctx) return null;
    const glow = ctx.createRadialGradient(
      snap.width / 2,
      snap.height / 2,
      Math.min(snap.width, snap.height) * 0.2,
      snap.width / 2,
      snap.height / 2,
      Math.max(snap.width, snap.height) * 0.6,
    );
    glow.addColorStop(0, "rgba(214,232,246,.08)");
    glow.addColorStop(1, "rgba(240,248,255,.5)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, snap.width, snap.height);
    const crystals = el.querySelector<HTMLCanvasElement>(".crystals");
    if (crystals) ctx.drawImage(crystals, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    strokeCracks(ctx, mesh, shown, mesh[0]?.length ?? 0);
    const blob = await new Promise<Blob | null>((r) => snap.toBlob(r));
    return blob ? URL.createObjectURL(blob) : null;
  }

  /**
   * Swaps the ice for shards cut along the cracks, which pop out from the tap and fall away.
   * Resolves once they're all gone.
   */
  private shatter(url: string, mesh: Pt[][], w: number, h: number): Promise<void> {
    const tap = mesh[0]?.[0] as Pt;
    const layer = document.createElement("div");
    layer.className = "shards";
    const anims: Animation[] = [];
    for (const poly of shards(mesh)) {
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      // Each shard is only as big as its piece of glass, on screen. A full-screen box per shard
      // costs a full-screen backing (and blur) each, and iOS kills the page for the memory.
      const xs = poly.map((p) => p[0]);
      const ys = poly.map((p) => p[1]);
      const left = Math.max(0, Math.floor(Math.min(...xs)));
      const top = Math.max(0, Math.floor(Math.min(...ys)));
      const right = Math.min(w, Math.ceil(Math.max(...xs)));
      const bottom = Math.min(h, Math.ceil(Math.max(...ys)));
      if (right <= left || bottom <= top) continue;
      const piece = document.createElement("div");
      piece.className = "shard";
      Object.assign(piece.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${right - left}px`,
        height: `${bottom - top}px`,
        backgroundImage: `url(${url})`,
        backgroundSize: `${w}px ${h}px`,
        backgroundPosition: `${-left}px ${-top}px`,
        clipPath: `polygon(${poly.map(([x, y]) => `${(x - left).toFixed(1)}px ${(y - top).toFixed(1)}px`).join(",")})`,
        transformOrigin: `${cx - left}px ${cy - top}px`,
      });
      layer.append(piece);
      const d = Math.hypot(cx - tap[0], cy - tap[1]) || 1;
      const [dx, dy] = [(cx - tap[0]) / d, (cy - tap[1]) / d];
      const push = 16 + Math.random() * 24;
      const spin = (Math.random() - 0.5) * 70;
      const drop = h - cy + 120 + Math.random() * 160;
      anims.push(
        piece.animate(
          [
            // A quick pop outwards, then gravity takes over with no pause between.
            { transform: "none", opacity: 1, easing: "cubic-bezier(.2,.7,.5,1)" },
            {
              transform: `translate(${dx * push}px, ${dy * push}px) rotate(${spin * 0.15}deg)`,
              opacity: 1,
              offset: 0.14,
              easing: "cubic-bezier(.4,0,.9,.6)",
            },
            {
              transform: `translate(${dx * push * 2.2}px, ${drop}px) rotate(${spin}deg) scale(.92)`,
              opacity: 0.2,
            },
          ],
          { duration: 900 + Math.random() * 350, delay: Math.min(110, d * 0.18), fill: "both" },
        ),
      );
    }
    document.body.append(layer);
    const fallen = Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
    // A slow renderer can drag the fall out: never leave the page locked for longer than it should take.
    const late = new Promise((r) => setTimeout(r, FALL_MS));
    return Promise.race([fallen, late])
      .finally(() => {
        layer.remove();
        URL.revokeObjectURL(url);
      })
      .then(() => undefined);
  }
}
