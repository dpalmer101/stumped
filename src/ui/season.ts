import { type Season, type SeasonDay, seasonBanner, seasonOf } from "../engine/season";

/** Our own copy, like QUOTES; shown instead of the day's quote. */
export const SEASON_QUOTES: Record<Season, readonly [quote: string, by: string]> = {
  christmas: ["Best present I ever got? Dropped on nought.", "Jimmy Stumps"],
  newyear: ["New year’s resolution: run the first one hard.", "Jimmy Stumps"],
};

// Fixed rather than random, so the snow is always evenly spread.
const FLAKES: readonly [left: number, size: number, secs: number, delay: number][] = [
  [3, 4, 11, 3],
  [10, 3, 14, 9],
  [16, 5, 9, 6],
  [22, 3, 12, 1],
  [27, 4, 13, 11],
  [34, 3, 10, 4],
  [39, 5, 15, 13],
  [45, 3, 11, 7],
  [51, 4, 12, 2],
  [57, 3, 9, 5],
  [63, 5, 14, 10],
  [69, 3, 13, 8],
  [74, 4, 10, 0.5],
  [80, 3, 15, 12],
  [86, 5, 11, 6.5],
  [92, 3, 12, 3.5],
  [97, 4, 13, 9.5],
  [6, 3, 10, 7.5],
  [30, 3, 12, 4.5],
  [53, 4, 14, 2.5],
  [77, 3, 9, 8.5],
  [18, 4, 13, 12.5],
  [42, 3, 11, 10.5],
  [65, 3, 12, 5.5],
  [88, 4, 10, 1.5],
];

export const snowHtml = (): string =>
  `<div class="snow" aria-hidden="true">${FLAKES.map(
    ([left, size, secs, delay], i) =>
      `<i style="left:${left}%;width:${size}px;height:${size}px;animation-name:fall-${i % 2 ? "b" : "a"};animation-duration:${secs}s;animation-delay:-${delay}s"></i>`,
  ).join("")}</div>`;

// Baubles are cricket balls: red and white, and pink for the day-night game.
const BAUBLES = [
  ["#b3202a", "#f1b3ad", ""],
  ["#ffffff", "#9aa6bd", ' stroke="#c9c3b3"'],
  ["#e01fb8", "#ffb3ef", ""],
] as const;

function bauble(x: number, y: number, kind: number, delay: number): string {
  const [fill, seam, edge] = BAUBLES[kind % BAUBLES.length] ?? BAUBLES[0];
  return `<g class="bauble" style="animation-delay:-${delay}s"><line x1="${x}" y1="${y}" x2="${x}" y2="${y + 5}" stroke="#7a5e2e"/><rect x="${x - 2}" y="${y + 4}" width="4" height="3" fill="#c9962b"/><circle cx="${x}" cy="${y + 13}" r="7" fill="${fill}"${edge}/><path d="M${x - 6.5} ${y + 11} Q${x} ${y + 15} ${x + 6.5} ${y + 11}" fill="none" stroke="${seam}" stroke-width="1.2"/></g>`;
}

const holly = (x: number) =>
  `<ellipse cx="${x - 6}" cy="6" rx="7" ry="3.5" fill="#1f6b3a" transform="rotate(-25 ${x - 6} 6)"/><ellipse cx="${x + 6}" cy="6" rx="7" ry="3.5" fill="#2c8a4c" transform="rotate(25 ${x + 6} 6)"/><circle cx="${x - 2}" cy="4" r="2.5" fill="#c0262d"/><circle cx="${x + 2}" cy="4" r="2.5" fill="#c0262d"/><circle cx="${x}" cy="1" r="2.5" fill="#c0262d"/>`;

export function garlandHtml(): string {
  let balls = "";
  for (let seg = 0; seg < 3; seg++) {
    const x0 = seg * 118;
    // Points a quarter, half and three quarters along each loop of the string.
    balls += bauble(x0 + 29.5, 15, seg, seg * 0.9 + 0.4);
    balls += bauble(x0 + 59, 18, seg + 1, seg * 0.7 + 1.3);
    balls += bauble(x0 + 88.5, 15, seg + 2, seg * 0.5 + 2.1);
  }
  return `<svg class="garland" aria-hidden="true" viewBox="0 -2 354 46"><path d="M0 6 Q59 30 118 6 Q177 30 236 6 Q295 30 354 6" fill="none" stroke="#1f6b3a" stroke-width="2.5"/>${balls}${holly(118)}${holly(236)}</svg>`;
}

const BURST = (() => {
  let s = "";
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    s += `<rect x="${(24 * Math.cos(a) - 2).toFixed(1)}" y="${(24 * Math.sin(a) - 2).toFixed(1)}" width="4" height="4"/>`;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    s += `<rect x="${(12 * Math.cos(a) - 1.5).toFixed(1)}" y="${(12 * Math.sin(a) - 1.5).toFixed(1)}" width="3" height="3"/>`;
  }
  return `${s}<rect x="-2" y="-2" width="4" height="4"/>`;
})();

const burst = (x: number, y: number, scale: number, fill: string, delay: number) =>
  `<g transform="translate(${x} ${y}) scale(${scale})" fill="${fill}"><g class="fw" style="animation-delay:-${delay}s">${BURST}</g></g>`;

const light = (x: number) =>
  `<rect x="${x + 3}" y="4" width="1" height="24" fill="#1d2858"/><rect x="${x}" y="0" width="7" height="4" fill="#1d2858"/>${[
    1, 2,
  ]
    .flatMap((y) =>
      [1, 3, 5].map((dx) => `<rect x="${x + dx}" y="${y}" width="1" height="1" fill="#fff3c4"/>`),
    )
    .join("")}`;

/** The night sky behind the logo: fireworks in the format colours, a ground and its floodlights. */
export const skyArt = (): string =>
  `<svg class="fireworks" aria-hidden="true" viewBox="0 0 390 184" preserveAspectRatio="xMidYMin slice" shape-rendering="crispEdges">${burst(44, 42, 1, "#f0b429", 0.3)}${burst(346, 40, 1, "#ff2bd6", 1.6)}${burst(126, 10, 0.6, "#22d3ee", 2.2)}${burst(270, 12, 0.6, "#ffffff", 0.9)}<g fill="#f0b429"><rect class="tw" x="88" y="40" width="3" height="3"/><rect class="tw" x="300" y="78" width="3" height="3" style="animation-delay:-0.7s"/><rect class="tw" x="196" y="6" width="3" height="3" style="animation-delay:-1.1s"/><rect class="tw" x="76" y="86" width="3" height="3" style="animation-delay:-1.4s"/></g></svg>
<svg class="ground" aria-hidden="true" viewBox="0 0 130 28" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges">${light(2)}${light(121)}<g fill="#060a1c"><rect x="0" y="22" width="30" height="6"/><rect x="30" y="24" width="14" height="4"/><rect x="44" y="21" width="20" height="7"/><rect x="46" y="20" width="16" height="1"/><rect x="50" y="19" width="8" height="1"/><rect x="54" y="17" width="1" height="2"/><rect x="64" y="25" width="26" height="3"/><rect x="90" y="23" width="18" height="5"/><rect x="108" y="21" width="22" height="7"/></g><g fill="#f0b429"><rect x="48" y="23" width="1" height="1"/><rect x="52" y="23" width="1" height="1"/><rect x="56" y="23" width="1" height="1"/><rect x="60" y="23" width="1" height="1"/></g></svg>`;

const HOLLY_ICON = `<svg aria-hidden="true" width="16" height="12" viewBox="0 0 16 12"><ellipse cx="4.5" cy="8" rx="4.5" ry="2.4" fill="#8fd19e" transform="rotate(-25 4.5 8)"/><ellipse cx="11.5" cy="8" rx="4.5" ry="2.4" fill="#8fd19e" transform="rotate(25 11.5 8)"/><circle cx="6.5" cy="4.5" r="2" fill="#ff8a80"/><circle cx="9.5" cy="4.5" r="2" fill="#ff8a80"/></svg>`;
const SPARK_ICON = `<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" shape-rendering="crispEdges" fill="currentColor"><rect x="5" y="0" width="2" height="12"/><rect x="0" y="5" width="12" height="2"/><rect x="2" y="2" width="2" height="2"/><rect x="8" y="2" width="2" height="2"/><rect x="2" y="8" width="2" height="2"/><rect x="8" y="8" width="2" height="2"/></svg>`;

export function bannerHtml(day: SeasonDay, now: Date): string {
  const icon = seasonOf(day) === "christmas" ? HOLLY_ICON : SPARK_ICON;
  return `<p class="season-banner">${icon}<span>${seasonBanner(day, now)}</span></p>`;
}
