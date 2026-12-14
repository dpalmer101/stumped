/**
 * Cricsheet (https://cricsheet.org) ball-by-ball data for the content tools: download it, index it
 * once, run question queries, and find each player's Wikipedia article through Wikidata.
 * Cricsheet data is under the Open Data Commons Attribution License; see docs/CONTENT.md.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CricsheetQuery } from "../src/engine/types";
import {
  type CricsheetMatch,
  type MatchSummary,
  runQuery,
  summariseMatch,
} from "./cricsheet-stats";
import { getJson } from "./wiki";

const DIR = ".cache/cricsheet";
const INDEX = join(DIR, "index.json");
const PEOPLE = join(DIR, "people.csv");
const DOWNLOADS = {
  "all_json.zip": "https://cricsheet.org/downloads/all_json.zip",
  "people.csv": "https://cricsheet.org/register/people.csv",
};

interface Index {
  /** Day the data was downloaded. */
  snapshot: string;
  matches: MatchSummary[];
}

async function download(url: string, file: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} downloading ${url}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** Downloads every match and the people register, and indexes the matches. */
export async function fetchCricsheet() {
  mkdirSync(DIR, { recursive: true });
  for (const [name, url] of Object.entries(DOWNLOADS)) {
    console.log(`Downloading ${url}`);
    await download(url, join(DIR, name));
  }
  const unzipped = join(DIR, "matches");
  rmSync(unzipped, { recursive: true, force: true });
  execFileSync("unzip", ["-q", "-o", join(DIR, "all_json.zip"), "-d", unzipped]);
  const files = readdirSync(unzipped).filter((f) => f.endsWith(".json"));
  const matches = files.map((f) =>
    summariseMatch(JSON.parse(readFileSync(join(unzipped, f), "utf8")) as CricsheetMatch),
  );
  const index: Index = { snapshot: new Date().toISOString().slice(0, 10), matches };
  writeFileSync(INDEX, JSON.stringify(index));
  rmSync(unzipped, { recursive: true, force: true });
  rmSync(join(DIR, "all_json.zip"));
  console.log(`Indexed ${matches.length} matches (snapshot ${index.snapshot}).`);
}

let index: Index | undefined;
function loadIndex(): Index {
  if (!index) {
    if (!existsSync(INDEX)) {
      throw new Error("No Cricsheet data yet: run npm run content:cricsheet-fetch");
    }
    index = JSON.parse(readFileSync(INDEX, "utf8")) as Index;
    if (index.matches.some((m) => !m.teams))
      throw new Error(
        "The Cricsheet index is from an older version: run npm run content:cricsheet-fetch",
      );
  }
  return index;
}

export function cricsheetSnapshot(): string {
  return loadIndex().snapshot;
}

/** Problems with a query that make its answers untrustworthy. */
export function queryProblems(q: CricsheetQuery): string[] {
  const problems: string[] = [];
  const snapshot = cricsheetSnapshot();
  // Cricsheet adds matches a few days after they're played.
  const settled = new Date(Date.parse(snapshot) - 7 * 86_400_000).toISOString().slice(0, 10);
  if (q.to > settled) {
    problems.push(
      `ends ${q.to}, too close to the Cricsheet data (${snapshot}) for every match to be in: re-fetch it or end by ${settled}`,
    );
  }
  // A misspelt name would silently drop matches and still leave a plausible answer list.
  const { matches } = loadIndex();
  const known = {
    matchTypes: new Set(matches.map((m) => m.matchType)),
    competitions: new Set(matches.map((m) => m.event)),
    teams: new Set(matches.flatMap((m) => Object.keys(m.teams))),
  };
  for (const v of Object.keys(q.renamed ?? {}))
    if (!known.teams.has(v)) problems.push(`renamed: no Cricsheet match has "${v}"`);
  for (const v of Object.values(q.renamed ?? {}))
    if (!known.teams.has(v)) problems.push(`renamed: no Cricsheet match has "${v}"`);
  for (const key of ["matchTypes", "competitions", "teams", "opponents"] as const) {
    const names = known[key === "opponents" ? "teams" : key];
    for (const v of q[key] ?? [])
      if (!names.has(v)) problems.push(`${key}: no Cricsheet match has "${v}"`);
  }
  return problems;
}

export function queryAnswers(q: CricsheetQuery): Map<string, number> {
  return runQuery(loadIndex().matches, q);
}

/** Splits one CSV line, allowing quoted fields. */
function csvFields(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

interface Person {
  name: string;
  cricinfo: string[];
}

let people: Map<string, Person> | undefined;
export function person(id: string): Person | undefined {
  if (!people) {
    const [header = "", ...lines] = readFileSync(PEOPLE, "utf8").trim().split("\n");
    const cols = csvFields(header);
    const loaded = new Map<string, Person>();
    for (const l of lines) {
      const f = csvFields(l);
      const field = (name: string) => f[cols.indexOf(name)] ?? "";
      const cricinfo = ["key_cricinfo", "key_cricinfo_2", "key_cricinfo_3"]
        .map(field)
        .filter(Boolean);
      loaded.set(field("identifier"), { name: field("name"), cricinfo });
    }
    people = loaded;
  }
  return people.get(id);
}

/** English Wikipedia article titles for Cricsheet people, found through their Cricinfo ids. */
export async function wikipediaArticles(ids: string[]): Promise<Map<string, string>> {
  const byCricinfo = new Map<string, string>();
  for (const id of ids) for (const c of person(id)?.cricinfo ?? []) byCricinfo.set(c, id);
  const keys = [...byCricinfo.keys()];
  const found = new Map<string, Set<string>>();
  for (let i = 0; i < keys.length; i += 150) {
    const values = keys
      .slice(i, i + 150)
      .map((k) => `"${k}"`)
      .join(" ");
    // P2697 is the ESPNcricinfo player id.
    const sparql = `SELECT ?id ?article WHERE { VALUES ?id { ${values} } ?item wdt:P2697 ?id . ?article schema:about ?item; schema:isPartOf <https://en.wikipedia.org/> }`;
    const data = await getJson<{
      results: { bindings: { id: { value: string }; article: { value: string } }[] };
    }>(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`);
    for (const b of data.results.bindings) {
      const title = decodeURIComponent(b.article.value.split("/wiki/")[1] ?? "").replace(/_/g, " ");
      const id = byCricinfo.get(b.id.value);
      if (id) found.set(id, (found.get(id) ?? new Set()).add(title));
    }
  }
  const out = new Map<string, string>();
  for (const [id, titles] of found) {
    // Someone with two Cricinfo ids can map to two articles; picking one could rank the wrong player.
    if (titles.size === 1) out.set(id, [...titles][0] as string);
    else
      console.log(
        `  ! ${person(id)?.name ?? id} (${id}) matches several articles: ${[...titles].join(", ")}`,
      );
  }
  return out;
}

/** "Wiaan Mulder" from "Wiaan Mulder", "Stuart Williams" from "Stuart Williams (cricketer)". */
export const nameFromTitle = (title: string) => title.replace(/\s*\([^)]*\)$/, "");
