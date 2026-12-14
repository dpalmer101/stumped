import { describe, expect, it } from "vitest";
import type { CricsheetQuery } from "../../src/engine/types";
import { type CricsheetMatch, runQuery, summariseMatch } from "../../tools/cricsheet-stats";

type Ball = [
  batter: string,
  bowler: string,
  nonStriker: string,
  runs: number,
  out?: [string, string],
];

const balls = (list: Ball[]) => [
  {
    deliveries: list.map(([batter, bowler, non_striker, runs, out]) => ({
      batter,
      bowler,
      non_striker,
      runs: { batter: runs, total: runs },
      ...(out ? { wickets: [{ kind: out[0], player_out: out[1] }] } : {}),
    })),
  },
];

function match(
  date: string,
  innings: CricsheetMatch["innings"],
  extra: Partial<CricsheetMatch["info"]> = {},
): CricsheetMatch {
  return {
    info: {
      dates: [date],
      match_type: "T20",
      gender: "male",
      team_type: "club",
      teams: ["Reds", "Blues"],
      event: { name: "Test League" },
      players: { Reds: ["Ann", "Bob"], Blues: ["Cat", "Dan"] },
      registry: { people: { Ann: "a1", Bob: "b1", Cat: "c1", Dan: "d1" } },
      ...extra,
    },
    innings,
  };
}

const query = (q: Partial<CricsheetQuery>): CricsheetQuery => ({
  matchTypes: ["T20"],
  gender: "male",
  to: "2030-01-01",
  stat: "runs",
  min: 0,
  ...q,
});

describe("summariseMatch", () => {
  it("counts runs, sixes, dismissals and bowlers' wickets per player", () => {
    const m = summariseMatch(
      match("2025-04-01", [
        {
          team: "Reds",
          overs: balls([
            ["Ann", "Cat", "Bob", 6],
            ["Ann", "Cat", "Bob", 4, ["caught", "Ann"]],
            ["Bob", "Cat", "Ann", 0, ["run out", "Bob"]],
          ]),
        },
      ]),
    );
    expect(m.players.a1).toMatchObject({ team: "Reds", innings: 1, runs: 10, sixes: 1, outs: 1 });
    expect(m.players.b1).toMatchObject({ innings: 1, runs: 0, outs: 1 });
    // A run out isn't the bowler's wicket.
    expect(m.players.c1).toMatchObject({ team: "Blues", wickets: 1, innings: 0 });
  });

  it("leaves super overs out, and doesn't count retiring hurt as out", () => {
    const m = summariseMatch(
      match("2025-04-01", [
        { team: "Reds", overs: balls([["Ann", "Cat", "Bob", 4, ["retired hurt", "Ann"]]]) },
        {
          team: "Reds",
          super_over: true,
          overs: balls([["Ann", "Cat", "Bob", 6, ["bowled", "Ann"]]]),
        },
      ]),
    );
    expect(m.players.a1).toMatchObject({ runs: 4, outs: 0, sixes: 0 });
    expect(m.players.c1?.wickets).toBe(0);
  });

  it("counts a hundred and a five-for per innings, and player of the match", () => {
    const hundred: Ball[] = Array.from({ length: 17 }, () => ["Ann", "Cat", "Bob", 6] as Ball);
    const five: Ball[] = ["Ann", "Bob", "Ann", "Bob", "Ann"].map(
      (p) => ["Ann", "Dan", "Bob", 0, ["bowled", p]] as Ball,
    );
    const m = summariseMatch(
      match("2025-04-01", [{ team: "Reds", overs: balls([...hundred, ...five]) }], {
        player_of_match: ["Ann"],
      }),
    );
    expect(m.players.a1).toMatchObject({ runs: 102, hundreds: 1, playerOfMatch: 1 });
    expect(m.players.d1).toMatchObject({ wickets: 5, fiveWicketHauls: 1 });
  });
});

describe("summariseMatch edge cases", () => {
  it("doesn't count an overthrow 6 as a six, and gives a timed-out batter an innings", () => {
    const m = match(
      "2025-04-01",
      [
        {
          team: "Reds",
          overs: [
            {
              deliveries: [
                {
                  batter: "Ann",
                  bowler: "Cat",
                  non_striker: "Bob",
                  runs: { batter: 6, total: 6, non_boundary: true },
                },
                {
                  batter: "Ann",
                  bowler: "Cat",
                  non_striker: "Bob",
                  runs: { batter: 0, total: 0 },
                  wickets: [{ kind: "timed out", player_out: "Dan" }],
                },
              ],
            },
          ],
        },
      ],
      { players: { Reds: ["Ann", "Bob", "Dan"], Blues: ["Cat"] } },
    );
    const s = summariseMatch(m);
    expect(s.players.a1).toMatchObject({ runs: 6, sixes: 0 });
    expect(s.players.d1).toMatchObject({ innings: 1, outs: 1, team: "Reds" });
  });
});

describe("runQuery", () => {
  const games = [
    summariseMatch(
      match("2024-05-01", [
        { team: "Reds", overs: balls([["Ann", "Cat", "Bob", 50, ["bowled", "Ann"]]]) },
      ]),
    ),
    summariseMatch(
      match("2025-05-01", [
        {
          team: "Reds",
          overs: balls([
            ["Ann", "Cat", "Bob", 30, ["bowled", "Ann"]],
            ["Bob", "Cat", "Ann", 5],
          ]),
        },
      ]),
    ),
    summariseMatch(
      match("2025-06-01", [{ team: "Reds", overs: balls([["Ann", "Cat", "Bob", 70]]) }], {
        event: { name: "Other Cup" },
      }),
    ),
  ];

  it("filters by date and competition and applies the threshold", () => {
    const q = query({ from: "2025-01-01", competitions: ["Test League"], min: 5 });
    expect([...runQuery(games, q)]).toEqual([
      ["a1", 30],
      ["b1", 5],
    ]);
  });

  it("averages runs per dismissal, needs a dismissal and the minimum innings", () => {
    const q = query({ stat: "average", min: 0, minInnings: 2 });
    // Ann: 150 runs, 2 outs in 3 innings. Bob: never out.
    expect([...runQuery(games, q)]).toEqual([["a1", 75]]);
  });

  it("counts matches and filters by the player's side", () => {
    expect(runQuery(games, query({ stat: "matches", min: 3, teams: ["Reds"] }))).toEqual(
      new Map([
        ["a1", 3],
        ["b1", 3],
      ]),
    );
    expect(runQuery(games, query({ stat: "matches", min: 1, teams: ["Blues"] })).has("a1")).toBe(
      false,
    );
  });
});

describe("team queries", () => {
  const game = (
    date: string,
    winner: string,
    by: number,
    reds: number,
    blues: number,
    teams = ["Reds", "Blues"],
  ) =>
    summariseMatch(
      match(
        date,
        [
          { team: teams[0] as string, overs: balls([["Ann", "Cat", "Bob", reds]]) },
          { team: teams[1] as string, overs: balls([["Cat", "Ann", "Dan", blues]]) },
        ],
        {
          teams,
          players: { [teams[0] as string]: ["Ann", "Bob"], [teams[1] as string]: ["Cat", "Dan"] },
          outcome: { winner, by: { runs: by } },
        },
      ),
    );
  const games = [
    game("2025-01-01", "Reds", 4, 6, 2),
    game("2025-02-01", "Blues", 1, 3, 4),
    game("2025-03-01", "Old Reds", 2, 5, 3, ["Old Reds", "Blues"]),
  ];

  it("sums wins and sixes, and takes the best total and margin", () => {
    const m = games[0];
    expect(m?.teams.Reds).toEqual({
      matches: 1,
      wins: 1,
      sixes: 1,
      highestTotal: 6,
      biggestWinRuns: 4,
    });
    expect(m?.teams.Blues).toMatchObject({ wins: 0, highestTotal: 2, biggestWinRuns: 0 });
    expect(runQuery(games, query({ by: "team", stat: "highestTotal", min: 4 }))).toEqual(
      new Map([
        ["Reds", 6],
        ["Blues", 4],
        ["Old Reds", 5],
      ]),
    );
  });

  it("counts a renamed side as one team, and filters by opponent", () => {
    const renamed = { "Old Reds": "Reds" };
    expect(runQuery(games, query({ by: "team", stat: "wins", min: 1, renamed }))).toEqual(
      new Map([
        ["Reds", 2],
        ["Blues", 1],
      ]),
    );
    expect(
      runQuery(games, query({ by: "team", stat: "wins", min: 1, renamed, opponents: ["Reds"] })),
    ).toEqual(new Map([["Blues", 1]]));
    // An old name in a filter means the same side.
    expect(
      runQuery(games, query({ by: "team", stat: "wins", min: 1, renamed, teams: ["Old Reds"] })),
    ).toEqual(new Map([["Reds", 2]]));
    // Players' sides are renamed too.
    expect(
      runQuery(games, query({ stat: "matches", min: 3, teams: ["Reds"], renamed })).get("a1"),
    ).toBe(3);
  });
});

describe("team totals and margins", () => {
  it("adds innings-level penalty runs, and doesn't count an innings win as a win by runs", () => {
    const s = summariseMatch(
      match(
        "2025-04-01",
        [{ team: "Reds", penalty_runs: { pre: 5 }, overs: balls([["Ann", "Cat", "Bob", 4]]) }],
        {
          outcome: { winner: "Reds", by: { innings: 1, runs: 209 } },
        },
      ),
    );
    expect(s.teams.Reds).toMatchObject({ highestTotal: 9, wins: 1, biggestWinRuns: 0 });
  });
});
