import { percentText } from "../engine/free-hit";
import { type FreeHitInsights, type Insights, MIN_BALLS, type Strength } from "../engine/insights";
import type { BallMark, Stats } from "../engine/stats";
import { TIER_LABEL, TIERS } from "../engine/types";

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
const one = (n: number) => n.toFixed(1);
const pct = (n: number) => `${Math.round(n)}%`;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CHART_PX = 64;

/** Headline tiles, then every ball by outcome: the scorecard shows these too. */
export function statTilesHtml(s: Stats): string {
  const tiles = [
    ["Played", s.played],
    ["Average", one(s.average)],
    ["Best", s.best],
    ["Streak", s.currentStreak],
    ["Best streak", s.bestStreak],
    ["Ducks", s.ducks],
  ]
    .map(
      ([label, value]) =>
        `<div class="tile"><b class="tile-value">${value}</b><span class="tile-label">${label}</span></div>`,
    )
    .join("");
  return `<div class="tiles">${tiles}</div>`;
}

export function tallyHtml(s: Stats): string {
  const marks: BallMark[] = [...TIERS, "out"];
  return `<ul class="tally">${marks
    .map(
      (m) =>
        `<li><span class="tier" data-t="${m}">${m === "out" ? "Out" : TIER_LABEL[m]}</span><b class="tally-count">${s.marks[m]}</b></li>`,
    )
    .join("")}</ul>`;
}

const figure = (value: string, label: string) =>
  `<div class="fig"><b class="fig-v">${value}</b><span class="fig-l">${label}</span></div>`;
const figures = (...fs: string[]) => `<div class="figs">${fs.join("")}</div>`;
const panel = (title: string, body: string, aside = "") =>
  `<section class="stat-panel"><div class="stat-panel-head"><h3 class="cat">${title}</h3>${aside ? `<span class="stat-panel-aside">${aside}</span>` : ""}</div>${body}</section>`;

/** Bars are drawn only for looks; each column's figure and label are its text. */
function columns(cols: { value: string; label: string; height: number; on?: boolean }[]) {
  return `<div class="cols">${cols
    .map(
      (c) =>
        `<div class="col${c.on ? " on" : ""}"><span class="col-value">${c.value}</span><i class="col-bar" aria-hidden="true" style="height:${Math.max(2, Math.round(c.height * CHART_PX))}px"></i>${c.label ? `<span class="col-label">${c.label}</span>` : ""}</div>`,
    )
    .join("")}</div>`;
}

function strengthRow(r: Strength, scale: number, best: boolean) {
  const sub = `${pct((r.hits / r.balls) * 100)} · ${r.balls}`;
  const width = scale ? Math.round((r.rate / scale) * 100) : 0;
  return `<li class="strength${best ? " best" : ""}">
    <span class="s-label" title="${esc(r.label)}">${esc(r.label)}</span>
    <span class="s-bar" aria-hidden="true"><i class="s-fill" style="width:${width}%"></i></span>
    <span class="s-value"><b class="s-rate">${one(r.rate)}</b><small class="s-sub">${sub}</small></span></li>`;
}

function strengthsHtml(i: Insights): string {
  const scored = i.groups.flatMap((g) => g.rows.filter((r) => r.enough));
  if (!scored.length) {
    return panel(
      "Strengths",
      `<p class="note">Your strengths show once you've faced ${MIN_BALLS} balls of a kind. Keep batting!</p>`,
    );
  }
  const scale = Math.max(...scored.map((r) => r.rate));
  const groups = i.groups
    .map((g) => ({ title: g.title, rows: g.rows.filter((r) => r.enough) }))
    .filter((g) => g.rows.length > 0)
    .map(
      (g) =>
        `<h4 class="stat-panel-sub">${g.title}</h4><ul class="strengths">${g.rows
          .map((r, k) => strengthRow(r, scale, k === 0 && g.rows.length > 1))
          .join("")}</ul>`,
    )
    .join("");
  return panel(
    "Strengths",
    `<p class="note">Runs a ball, then the share of balls hit and how many you've faced.</p>${groups}`,
  );
}

function spotsHtml(i: Insights): string {
  if (!i.sweetSpot) return "";
  const spot = (cls: string, title: string, s: Strength) =>
    `<div class="spot ${cls}"><span class="cat">${title}</span><b class="spot-name">${esc(s.label)}</b><span class="spot-sub">${one(s.rate)} runs a ball · ${s.balls} balls</span></div>`;
  return `<div class="spots">${spot("sweet", "Sweet spot", i.sweetSpot)}${
    i.nemesis ? spot("nemesis", "Nemesis", i.nemesis) : ""
  }</div>`;
}

function formHtml(i: Insights, s: Stats): string {
  if (i.form.length < 2) return "";
  const max = Math.max(1, ...i.form.map((f) => f.runs));
  const recent = i.form.length - 7;
  return panel(
    "Form",
    `${columns(i.form.map((f, k) => ({ value: String(f.runs), label: "", height: f.runs / max, on: k >= recent })))}
    ${figures(
      ...(i.recentAverage === null ? [] : [figure(one(i.recentAverage), "Average, last 7")]),
      figure(one(s.average), "Average, all time"),
    )}`,
    `Last ${i.form.length} innings`,
  );
}

function ballsHtml(i: Insights, s: Stats): string {
  const { balls, hits, runs, sixOrBetter } = i.balls;
  const bar = [...TIERS, "out" as const]
    .filter((m) => s.marks[m] > 0)
    .map((m) => `<i style="flex:${s.marks[m]};background:var(--t-${m})"></i>`)
    .join("");
  return panel(
    "Every ball you've faced",
    `<div class="mix" aria-hidden="true">${bar}</div>${tallyHtml(s)}
    ${figures(
      figure(pct(balls ? (hits / balls) * 100 : 0), "Balls hit"),
      figure(pct(hits ? (sixOrBetter / hits) * 100 : 0), "Hits a Six or better"),
      figure(one(balls ? runs / balls : 0), "Runs a ball"),
    )}`,
  );
}

function overHtml(i: Insights): string {
  const max = Math.max(...i.byBall.map((b) => b.rate), 0.1);
  const outs = i.byBall.map((b) => b.outs);
  const worst = Math.max(...outs);
  const first = i.byBall[0]?.rate ?? 0;
  const last = i.byBall.at(-1)?.rate ?? 0;
  const shape =
    first - last >= 0.5 ? "Strong starter. " : last - first >= 0.5 ? "Strong finisher. " : "";
  const outBall = worst > 0 ? ` Ball ${outs.indexOf(worst) + 1} gets you out most.` : "";
  return panel(
    "Through the over",
    `${columns(
      i.byBall.map((b, k) => ({
        value: one(b.rate),
        label: `Ball ${k + 1}`,
        height: b.rate / max,
        on: true,
      })),
    )}
    <div class="outs">${outs.map((n) => `<span class="out"><b class="out-n">${n}</b> out</span>`).join("")}</div>
    <p class="note">${shape}Runs a ball on each ball of the over.${outBall}</p>
    ${figures(
      figure(one(i.wicketsPerInnings), "Wickets an innings"),
      figure(String(i.noWickets), "Innings without a wicket"),
      figure(String(i.longestStand), "Most balls without a wicket"),
    )}`,
  );
}

function weekHtml(i: Insights): string {
  const values = i.byWeekday.filter((v): v is number => v !== null);
  const max = Math.max(1, ...values);
  const top = Math.max(...values);
  return panel(
    "Day of the week",
    `${columns(
      i.byWeekday.map((v, k) => ({
        value: v === null ? "–" : one(v),
        label: WEEKDAYS[k] ?? "",
        height: v === null ? 0 : v / max,
        on: v === top,
      })),
    )}
    ${figures(
      ...(i.onTheDay.played
        ? [figure(one(i.onTheDay.average), `On the day · ${i.onTheDay.played}`)]
        : []),
      ...(i.archive.played
        ? [figure(one(i.archive.average), `From the archive · ${i.archive.played}`)]
        : []),
    )}`,
    "Average score",
  );
}

function bestsHtml(i: Insights, s: Stats, dayLabel: (puzzle: number) => string): string {
  const row = (label: string, value: string | number, when = "") =>
    `<li><span class="b-label">${label}</span><small class="b-when">${when}</small><b class="b-value">${value}</b></li>`;
  const { score, outOfTheGround, boundaries } = i.bests;
  const rows = [
    score && row("Highest score", score.value, dayLabel(score.puzzle)),
    outOfTheGround &&
      row(
        "Out of the grounds in an innings",
        outOfTheGround.value,
        dayLabel(outOfTheGround.puzzle),
      ),
    boundaries && row("Boundaries in an innings", boundaries.value, dayLabel(boundaries.puzzle)),
    i.longestStand && row("Balls in a row without a wicket", i.longestStand),
    s.bestStreak && row("Best streak", s.bestStreak),
  ].filter(Boolean);
  return rows.length ? panel("Personal bests", `<ul class="bests">${rows.join("")}</ul>`) : "";
}

function freeHitHtml(f: FreeHitInsights | null): string {
  if (!f?.played) return "";
  const units = f.byUnit;
  const note =
    units.length > 1
      ? `<p class="note">Closest on <b>${esc(units[0]?.unit ?? "")}</b> questions, furthest on <b>${esc(units.at(-1)?.unit ?? "")}</b>.</p>`
      : "";
  return panel(
    "Free Hit",
    `${figures(
      figure(f.averageOff === null ? "–" : percentText(f.averageOff), "Average off"),
      figure(f.closest ? percentText(f.closest.off) : "–", "Closest guess"),
      figure(String(f.bullseyes), "Bullseyes"),
    )}${note}`,
    `${f.played} ${f.played === 1 ? "Sunday" : "Sundays"}`,
  );
}

export interface StatsPage {
  stats: Stats;
  insights: Insights;
  /** The day's questions, which the strengths need, load separately. */
  questions: "loading" | "failed" | "ready";
  freeHit: FreeHitInsights | null;
  dayLabel: (puzzle: number) => string;
  back: string;
  /** False while what the export needs is still loading. */
  exportReady: boolean;
  exportStatus: string;
}

export function statsPageHtml(p: StatsPage): string {
  const { stats: s, insights: i } = p;
  const head = `<div class="stats-head"><h2>Your stats</h2>
    <p>${s.played} innings · ${i.balls.balls} balls</p></div>`;
  const backBtn = `<button class="btn wide stats-back" data-act="stats-back">${p.back}</button>`;
  if (!s.played) {
    return `${head}<p class="note">Play an innings and your stats start here.</p>${backBtn}`;
  }
  const strengths =
    p.questions === "ready"
      ? strengthsHtml(i)
      : panel(
          "Strengths",
          p.questions === "failed"
            ? `<p class="note">Couldn't load your strengths. Check your connection.</p>`
            : `<p class="note" role="status">Working out your strengths…</p>`,
        );
  return `${head}${statTilesHtml(s)}${spotsHtml(i)}${formHtml(i, s)}${ballsHtml(i, s)}${strengths}${overHtml(i)}${weekHtml(i)}${bestsHtml(i, s, p.dayLabel)}${freeHitHtml(p.freeHit)}
    <p class="note fine">Worked out from the innings saved on this device.</p>
    <div class="stats-actions"><button class="btn ghost" data-act="stats-export"${p.exportReady ? "" : " disabled"}>Export data</button>${backBtn}</div>
    <p class="note fine" id="export-status" role="status">${p.exportStatus}</p>`;
}
