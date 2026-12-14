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
    outcome?: { winner?: string; by?: { runs?: number; wickets?: number; innings?: number } };
  };
  innings: {
    team: string;
    super_over?: boolean;
    penalty_runs?: { pre?: number; post?: number };
    overs?: {
      deliveries: {
        batter: string;
        bowler: string;
        non_striker: string;
        // non_boundary marks a 4 or 6 that was run or came from overthrows.
        runs: { batter: number; total: number; non_boundary?: boolean };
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

/** One side's figures in one match. */
export interface TeamLine {
  matches: number;
  wins: number;
  sixes: number;
  highestTotal: number;
  biggestWinRuns: number;
}

export interface MatchSummary {
  date: string;
  matchType: string;
  gender: string;
  teamType: string;
  event?: string;
  /** Keyed by Cricsheet person identifier. */
  players: Record<string, PlayerLine>;
  /** Keyed by team name. */
  teams: Record<string, TeamLine>;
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
  const won = info.outcome?.winner;
  const teams: Record<string, TeamLine> = {};
  for (const t of info.teams)
    teams[t] = {
      matches: 1,
      wins: t === won ? 1 : 0,
      sixes: 0,
      highestTotal: 0,
      // An innings win's runs aren't a win by runs.
      biggestWinRuns: t === won && !info.outcome?.by?.innings ? (info.outcome?.by?.runs ?? 0) : 0,
    };
  // Super overs settle ties; they don't count in players' figures.
  for (const inn of m.innings.filter((i) => !i.super_over)) {
    const fielding = info.teams.find((t) => t !== inn.team) ?? inn.team;
    const runs = new Map<string, number>();
    const wickets = new Map<string, number>();
    const side = teams[inn.team];
    let total = (inn.penalty_runs?.pre ?? 0) + (inn.penalty_runs?.post ?? 0);
    for (const over of inn.overs ?? []) {
      for (const d of over.deliveries) {
        total += d.runs.total;
        for (const n of [d.batter, d.non_striker]) if (!runs.has(n)) runs.set(n, 0);
        runs.set(d.batter, (runs.get(d.batter) ?? 0) + d.runs.batter);
        if (d.runs.batter === 6 && !d.runs.non_boundary) {
          line(d.batter, inn.team).sixes += 1;
          if (side) side.sixes += 1;
        }
        for (const w of d.wickets ?? []) {
          // A batter timed out never faces a ball but still had an innings.
          if (!runs.has(w.player_out)) runs.set(w.player_out, 0);
          if (!NOT_OUT_KINDS.has(w.kind)) line(w.player_out, inn.team).outs += 1;
          if (BOWLER_KINDS.has(w.kind)) wickets.set(d.bowler, (wickets.get(d.bowler) ?? 0) + 1);
        }
      }
    }
    if (side) side.highestTotal = Math.max(side.highestTotal, total);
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
    teams,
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

// Best single match rather than a sum.
const BEST: ReadonlySet<string> = new Set(["highestTotal", "biggestWinRuns"]);

/** Each qualifying player's (or team's) stat, keyed by Cricsheet person identifier (or team name). */
export function runQuery(all: MatchSummary[], q: CricsheetQuery): Map<string, number> {
  const name = (team: string) => {
    let n = team;
    // Follow chains (A→B→C), stopping on a loop.
    for (let i = 0; i < 10 && q.renamed?.[n]; i++) n = q.renamed[n] as string;
    return n;
  };
  const teams = q.teams?.map(name);
  const opponents = q.opponents?.map(name);
  const totals = new Map<string, Record<string, number>>();
  for (const m of all) {
    if (!inQuery(m, q)) continue;
    const sides = Object.keys(m.teams).map(name);
    const lines: [string, string, Record<string, number>][] =
      q.by === "team"
        ? Object.entries(m.teams).map(([t, l]) => [name(t), name(t), { ...l }])
        : Object.entries(m.players).map(([id, p]) => {
            const { team, ...figures } = p;
            return [id, name(team), figures];
          });
    for (const [id, side, line] of lines) {
      if (teams && !teams.includes(side)) continue;
      if (opponents && !sides.some((s) => s !== side && opponents.includes(s))) continue;
      const t = totals.get(id);
      if (!t) {
        totals.set(id, line);
        continue;
      }
      for (const [k, v] of Object.entries(line))
        t[k] = BEST.has(k) ? Math.max(t[k] ?? 0, v) : (t[k] ?? 0) + v;
    }
  }
  const out = new Map<string, number>();
  for (const [id, t] of totals) {
    let value = t[q.stat === "average" ? "runs" : q.stat] ?? 0;
    if (q.stat === "average") {
      // No dismissals means no average.
      if (!t.outs || (t.innings ?? 0) < (q.minInnings ?? 1)) continue;
      value = Math.round((value / t.outs) * 100) / 100;
    }
    if (value >= q.min) out.set(id, value);
  }
  return out;
}
