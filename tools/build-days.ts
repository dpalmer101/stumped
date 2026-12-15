/**
 * Writes one file per scheduled day into public/days/ with just what the game needs to play it.
 * Runs before dev and build (see package.json); the output is generated, so it isn't committed.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { type DayFile, dayFileName, freeHitFileName } from "../src/data/index";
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
readFreeHits().forEach((q, i) => {
  writeFileSync(`public/${freeHitFileName(i + 1)}`, JSON.stringify(playableFreeHit(q)));
});
publishLocks();
console.log(`Wrote ${schedule.days.length} day file(s) to public/days`);
