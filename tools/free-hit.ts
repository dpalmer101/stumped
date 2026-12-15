/** Free Hit (Sunday's number question): reading, verifying and locking. See docs/CONTENT.md. */
import { readFileSync, writeFileSync } from "node:fs";
import { freeHitFileName } from "../src/data/index";
import { type FreeHitQuestion, freeHitNumber } from "../src/engine/free-hit";
import { latestStartedPuzzle } from "../src/engine/locks";
import type { Schedule } from "../src/engine/types";
import { LIVE_LOCKS } from "./days";
import { API, getJson } from "./wiki";

const FILE = "src/data/free-hit.json";

/** Where the answer is: a figure in the career table of a cricketer's Wikipedia infobox. */
export interface FreeHitSource {
  article: string;
  /** The table column, by the article it links to: "Test cricket", "First-class cricket". */
  format: string;
  stat: "matches" | "runs" | "deliveries" | "wickets";
}
/** In Sunday order: the first is for FREE_HIT_FROM. */
export interface StoredFreeHit extends FreeHitQuestion {
  source: FreeHitSource;
  /** Date `content:free-hit` last found this answer on Wikipedia. */
  verified?: string;
}

export const readFreeHits = () => JSON.parse(readFileSync(FILE, "utf8")) as StoredFreeHit[];

/** Just what the game needs, as published. */
export const playableFreeHit = ({
  id,
  prompt,
  unit,
  answer,
}: FreeHitQuestion): FreeHitQuestion => ({
  id,
  prompt,
  unit,
  answer,
});

/** The figure in an infobox's career columns, or null if it isn't there as a plain number. */
export function infoboxFigure(wikitext: string, { format, stat }: FreeHitSource): number | null {
  const field = (name: string) =>
    wikitext.match(new RegExp(`^[ \\t]*\\|[ \\t]*${name}[ \\t]*=[ \\t]*(.*)$`, "m"))?.[1]?.trim();
  for (let n = 1; n <= 6; n++) {
    const link = field(`column${n}`)?.match(/\[\[([^\]|]+)/)?.[1];
    if (link?.trim().toLowerCase() !== format.toLowerCase()) continue;
    const digits = field(`${stat}${n}`)?.match(/^([\d,]+)\s*(?:<|\{|$)/)?.[1];
    return digits ? Number(digits.replace(/,/g, "")) : null;
  }
  return null;
}

/** How many questions are for Sundays that have started somewhere, so can't change. */
function startedCount(now: Date): number {
  const { launchDate } = JSON.parse(readFileSync("src/data/schedule.json", "utf8")) as Schedule;
  const latest = latestStartedPuzzle(now, launchDate);
  for (let p = latest; p > latest - 7; p--) {
    const n = freeHitNumber(p, launchDate);
    if (n !== null) return n;
  }
  return 0;
}

/** Takes every answer from Wikipedia; a started Sunday's is only checked, never changed. */
export async function verifyFreeHits(now = new Date()) {
  const freeHits = readFreeHits();
  const started = startedCount(now);
  for (const [i, q] of freeHits.entries()) {
    const url = `${API}?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(q.source.article)}`;
    const data = await getJson<{
      query: { pages: { revisions?: { slots: { main: { content: string } } }[] }[] };
    }>(url);
    const text = data.query.pages[0]?.revisions?.[0]?.slots.main.content ?? "";
    const found = infoboxFigure(text, q.source);
    if (found === null || (i < started && found !== q.answer)) {
      console.log(`✗ ${q.id}: stored ${q.answer}, Wikipedia has ${found ?? "no such figure"}`);
      process.exitCode = 1;
      continue;
    }
    console.log(`✓ ${q.id}: ${found}${q.answer === found ? "" : ` (was ${q.answer})`}`);
    q.answer = found;
    q.verified = now.toISOString().slice(0, 10);
  }
  writeFileSync(FILE, `${JSON.stringify(freeHits, null, 2)}\n`);
}

/** CI: a Sunday that has started keeps the question that's live. */
export async function checkFreeHits(base = LIVE_LOCKS, now = new Date()) {
  const freeHits = readFreeHits();
  const problems: string[] = [];
  for (let n = 1; n <= startedCount(now); n++) {
    const res = await fetch(new URL(`${freeHitFileName(n)}?t=${Date.now()}`, base));
    // Not live yet, so nobody has played it: one added after its Sunday began, say.
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Couldn't read live Free Hit ${n} (${res.status})`);
    const live = JSON.stringify(await res.json());
    const local = freeHits[n - 1];
    if (!local || JSON.stringify(playableFreeHit(local)) !== live) problems.push(`Sunday ${n}`);
  }
  if (problems.length)
    throw new Error(`Started Free Hit questions differ from live: ${problems.join(", ")}`);
  console.log("Started Free Hit questions match the live site");
}
