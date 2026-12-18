/**
 * Writes one file per scheduled day into public/days/ with just what the game needs to play it.
 * Runs before dev and build (see package.json); the output is generated, so it isn't committed.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import {
  type DayFile,
  dayFileName,
  type FactsFile,
  factsFileName,
  freeHitFileName,
} from "../src/data/index";
import { toFacts } from "../src/engine/insights";
import { buildDays } from "../src/engine/locks";
import { publishLocks, readDays } from "./days";
import { playableFreeHit, readFreeHits } from "./free-hit";

const { pool, schedule } = readDays();
rmSync("public/days", { recursive: true, force: true });
mkdirSync("public/days", { recursive: true });
buildDays(pool, schedule, { withDecoys: true }).forEach((questions, i) => {
  const file: DayFile = { questions };
  writeFileSync(`public/${dayFileName(i)}`, JSON.stringify(file));
});
const byId = new Map(pool.map((q) => [q.id, q]));
const facts: FactsFile = {
  days: schedule.days.map((ids) =>
    ids.flatMap((id) => {
      const q = byId.get(id);
      return q ? [toFacts(q)] : [];
    }),
  ),
};
writeFileSync(`public/${factsFileName}`, JSON.stringify(facts));
readFreeHits().forEach((q, i) => {
  writeFileSync(`public/${freeHitFileName(i + 1)}`, JSON.stringify(playableFreeHit(q)));
});
publishLocks();
console.log(`Wrote ${schedule.days.length} day file(s) to public/days`);
