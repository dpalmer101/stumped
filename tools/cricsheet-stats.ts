/** Per-player stats from Cricsheet match files, and the queries questions run over them. */
import type { CricsheetQuery } from "../src/engine/types";

/** The parts of a Cricsheet JSON match file (https://cricsheet.org/format/json/) we read. */
export interface CricsheetMatch {
  info: {
    dates: string[];
    match_type: string;
    gender: string;
    team_type: string;
    teams: string[];
    event?: { name?: string };
    players: Record<string, string[]>;
    registry: { people: Record<string, string> };
    player_of_match?: string[];
  };
  innings: {
    team: string;
    super_over?: boolean;
    overs?: {
      deliveries: {
        batter: string;
        bowler: string;
        non_striker: string;
        // non_boundary marks a 4 or 6 that was run or came from overthrows.
        runs: { batter: number; non_boundary?: boolean };
        wickets?: { kind: string; player_out: string }[];
      }[];
    }[];
  }[];
}

/** One player's figures in one match. */
export interface PlayerLine {
  team: string;
  matches: number;
  innings: number;
  runs: number;
  outs: number;
  hundreds: number;
  sixes: number;
  wickets: number;
  fiveWicketHauls: number;
  playerOfMatch: number;
}

export interface MatchSummary {
  date: string;
  matchType: string;
  gender: string;
  teamType: string;
  event?: string;
  /** Keyed by Cricsheet person identifier. */
  players: Record<string, PlayerLine>;
}

const BOWLER_KINDS = new Set([
  "bowled",
  "caught",
  "caught and bowled",
  "lbw",
  "stumped",
  "hit wicket",
]);
// Retiring hurt or not out isn't a dismissal; "retired out" is.
const NOT_OUT_KINDS = new Set(["retired hurt", "retired not out"]);

export function summariseMatch(m: CricsheetMatch): MatchSummary {
  const { info } = m;
  // A player missing from the registry still gets counted, under their name.
  const id = (name: string) => info.registry.people[name] ?? `name:${name}`;
  const players: Record<string, PlayerLine> = {};
  // Substitutes can bat or bowl without being in the listed XI, so lines are made on first use.
  const line = (name: string, team: string): PlayerLine => {
    const key = id(name);
    players[key] ??= {
      team,
      matches: 1,
      innings: 0,
      runs: 0,
      outs: 0,
      hundreds: 0,
      sixes: 0,
      wickets: 0,
      fiveWicketHauls: 0,
      playerOfMatch: 0,
    };
    return players[key];
  };
  for (const [team, names] of Object.entries(info.players)) for (const n of names) line(n, team);
  // Super overs settle ties; they don't count in players' figures.
  for (const inn of m.innings.filter((i) => !i.super_over)) {
    const fielding = info.teams.find((t) => t !== inn.team) ?? inn.team;
    const runs = new Map<string, number>();
    const wickets = new Map<string, number>();
    for (const over of inn.overs ?? []) {
      for (const d of over.deliveries) {
        for (const n of [d.batter, d.non_striker]) if (!runs.has(n)) runs.set(n, 0);
        runs.set(d.batter, (runs.get(d.batter) ?? 0) + d.runs.batter);
        if (d.runs.batter === 6 && !d.runs.non_boundary) line(d.batter, inn.team).sixes += 1;
        for (const w of d.wickets ?? []) {
          // A batter timed out never faces a ball but still had an innings.
          if (!runs.has(w.player_out)) runs.set(w.player_out, 0);
          if (!NOT_OUT_KINDS.has(w.kind)) line(w.player_out, inn.team).outs += 1;
          if (BOWLER_KINDS.has(w.kind)) wickets.set(d.bowler, (wickets.get(d.bowler) ?? 0) + 1);
        }
      }
    }
    for (const [n, r] of runs) {
      const p = line(n, inn.team);
      p.innings += 1;
      p.runs += r;
      if (r >= 100) p.hundreds += 1;
    }
    for (const [n, w] of wickets) {
      const p = line(n, fielding);
      p.wickets += w;
      if (w >= 5) p.fiveWicketHauls += 1;
    }
  }
  for (const n of info.player_of_match ?? []) {
    const key = id(n);
    if (players[key]) players[key].playerOfMatch += 1;
  }
  return {
    date: info.dates[0] ?? "",
    matchType: info.match_type,
    gender: info.gender,
    teamType: info.team_type,
    event: info.event?.name,
    players,
  };
}

export function inQuery(m: MatchSummary, q: CricsheetQuery): boolean {
  return (
    q.matchTypes.includes(m.matchType) &&
    m.gender === q.gender &&
    (!q.teamType || m.teamType === q.teamType) &&
    (!q.competitions || (m.event !== undefined && q.competitions.includes(m.event))) &&
    (!q.from || m.date >= q.from) &&
    m.date <= q.to
  );
}

/** Each qualifying player's stat, keyed by Cricsheet person identifier. */
export function runQuery(all: MatchSummary[], q: CricsheetQuery): Map<string, number> {
  const totals = new Map<string, PlayerLine>();
  for (const m of all) {
    if (!inQuery(m, q)) continue;
    for (const [id, p] of Object.entries(m.players)) {
      if (q.teams && !q.teams.includes(p.team)) continue;
      const t = totals.get(id);
      if (!t) {
        totals.set(id, { ...p });
        continue;
      }
      for (const k of Object.keys(p) as (keyof PlayerLine)[]) {
        if (k !== "team") t[k] += p[k];
      }
    }
  }
  const out = new Map<string, number>();
  for (const [id, t] of totals) {
    let value = t[q.stat === "average" ? "runs" : q.stat];
    if (q.stat === "average") {
      // No dismissals means no average.
      if (!t.outs || t.innings < (q.minInnings ?? 1)) continue;
      value = Math.round((t.runs / t.outs) * 100) / 100;
    }
    if (value >= q.min) out.set(id, value);
  }
  return out;
}
