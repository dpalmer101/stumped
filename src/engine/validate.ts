import { bandFor, bandOf, isDelivery } from "./delivery";
import { hash } from "./hash";
import { startedQuestionIds } from "./locks";
import { answerKeys } from "./match";
import { computeTiers } from "./rarity";
import { rate } from "./rating";
import {
  COUNTRY_RULE_FROM_DAY,
  dayProblems,
  scheduleProblems,
  WOMEN_RULE_FROM_DAY,
} from "./schedule";
import {
  type Answer,
  BALLS_PER_INNINGS,
  CRICSHEET_STATS,
  CRICSHEET_TEAM_STATS,
  MIN_ANSWERS,
  MIN_COUNTY_ANSWERS,
  MIN_SQUAD_ANSWERS,
  type Question,
  type Schedule,
  TAGS,
  TIERS,
} from "./types";

const MIN_PER_TIER = { ootg: 1, six: 2, four: 2, two: 2, single: 2 } as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const WIKI_URL = /^https:\/\/en\.wikipedia\.org\/wiki\/[^\s]+$/;

export function validateQuestion(q: Question): string[] {
  const errors: string[] = [];
  const at = (msg: string) => errors.push(`${q.id || "<no id>"}: ${msg}`);

  for (const field of ["id", "prompt", "category", "answerType"] as const) {
    if (!q[field]?.trim()) at(`missing ${field}`);
  }
  if (!q.sources?.length) at("needs at least one Wikipedia source");
  for (const url of q.sources ?? []) {
    if (!WIKI_URL.test(url)) at(`source is not an English Wikipedia article: ${url}`);
  }
  if (q.cricsheet) {
    const c = q.cricsheet;
    if (!c.matchTypes?.length) at("cricsheet needs matchTypes");
    const byTeam = c.by === "team";
    const stats: readonly string[] = byTeam ? CRICSHEET_TEAM_STATS : CRICSHEET_STATS;
    if (!stats.includes(c.stat))
      at(`cricsheet stat ${c.stat} isn't one for ${byTeam ? "teams" : "players"}`);
    if (!ISO_DATE.test(c.to ?? "") || (c.from && !ISO_DATE.test(c.from)))
      at("cricsheet needs a `to` date (and any `from`) as YYYY-MM-DD");
    if (typeof c.min !== "number") at("cricsheet needs a numeric `min`");
    // Without it, team articles can't be told apart ("Sussex cricket team" is the 18th-century side).
    if (byTeam && !c.teamType) at("cricsheet by team needs teamType");
    if (byTeam ? !["country", "team", "county"].includes(q.answerType) : q.answerType !== "player")
      at(`cricsheet by ${byTeam ? "team" : "player"} doesn't suit answerType ${q.answerType}`);
    for (const a of q.answers ?? []) {
      if (a.missingFromCricsheet !== undefined) {
        // Player questions accept Cricsheet's figures as they are (docs/CONTENT.md).
        if (!byTeam) at(`"${a.name}": missingFromCricsheet is only for team questions`);
        else if (a.cricsheet)
          at(`"${a.name}" has a Cricsheet id, so can't be missingFromCricsheet`);
        else if (!a.missingFromCricsheet.trim())
          at(`"${a.name}" missingFromCricsheet needs a reason`);
      } else if (!a.cricsheet)
        at(`"${a.name}" needs its Cricsheet id (run npm run content:cricsheet)`);
    }
  }
  if (!q.tags?.length) at("needs tags");
  for (const tag of q.tags ?? [])
    if (!(TAGS as readonly string[]).includes(tag)) at(`unknown tag ${tag}`);
  const metrics = q.metrics?.length ?? 0;
  if (q.specificWeight !== undefined && !(q.specificWeight >= 0 && q.specificWeight <= 1)) {
    at("specificWeight must be between 0 and 1");
  }
  if (q.asOf !== undefined && !ISO_DATE.test(q.asOf)) at(`asOf must be YYYY-MM-DD`);
  for (const factor of ["recency", "breadth", "conditions"] as const) {
    if (![0, 1, 2].includes(q.rating?.[factor] as number)) at(`rating.${factor} must be 0, 1 or 2`);
  }
  if (!isDelivery(q.delivery)) at("needs a delivery from its difficulty band (docs/CONTENT.md)");
  const minAnswers = q.squad
    ? MIN_SQUAD_ANSWERS
    : q.answerType === "county"
      ? MIN_COUNTY_ANSWERS
      : MIN_ANSWERS;
  if (q.answers.length < minAnswers) at(`has ${q.answers.length} answers, needs ${minAnswers}`);

  for (const tier of TIERS) {
    const n = q.answers.filter((a) => a.tier === tier).length;
    if (tier === "ootg" && n !== 1) at(`needs exactly 1 ootg answer, has ${n}`);
    else if (n < MIN_PER_TIER[tier]) at(`needs at least ${MIN_PER_TIER[tier]} ${tier}, has ${n}`);
  }

  const seen = new Map<string, string>();
  for (const a of q.answers) {
    if (!(TIERS as readonly string[]).includes(a.tier))
      at(`"${a.name}" has unknown tier ${a.tier}`);
    if (metrics && (a.values?.length !== metrics || !a.values.every(Number.isFinite))) {
      at(`"${a.name}" needs ${metrics} metric value(s)`);
    }
    if (a.override && !a.override.reason?.trim()) at(`"${a.name}" override needs a reason`);
    for (const key of answerKeys(a)) {
      const owner = seen.get(key);
      if (owner !== undefined && owner !== a.name)
        at(`"${a.name}" and "${owner}" share key "${key}"`);
      else if (owner === a.name) at(`"${a.name}" repeats key "${key}"`);
      seen.set(key, a.name);
    }
  }
  return errors;
}

export function validateBank(
  questions: Question[],
  schedule: Schedule,
  now: Date = new Date(),
): string[] {
  const errors = questions.flatMap(validateQuestion);
  const ids = new Set<string>();
  for (const q of questions) {
    if (ids.has(q.id)) errors.push(`duplicate question id ${q.id}`);
    ids.add(q.id);
  }

  if (!ISO_DATE.test(schedule.launchDate)) errors.push("schedule launchDate must be YYYY-MM-DD");
  const byId = new Map(questions.map((q) => [q.id, q]));
  schedule.days.forEach((day, i) => {
    const label = `day ${i + 1}`;
    const qs = day.map((id) => byId.get(id)).filter((q): q is Question => !!q);
    const countryRule = i + 1 >= COUNTRY_RULE_FROM_DAY;
    const womenRule = i + 1 >= WOMEN_RULE_FROM_DAY;
    for (const p of dayProblems(qs, { countryRule, womenRule })) errors.push(`${label}: ${p}`);
    if (day.length !== BALLS_PER_INNINGS) errors.push(`${label} has ${day.length} questions`);
    if (new Set(day).size !== day.length) errors.push(`${label} repeats a question`);
    for (const id of day) if (!ids.has(id)) errors.push(`${label} uses unknown question ${id}`);
  });
  const days = schedule.days.map((d) =>
    d.map((id) => byId.get(id)).filter((q): q is Question => !!q),
  );
  errors.push(...scheduleProblems(days));

  // Fame is measured against the bank, so a score can drift as questions are added; a question
  // on a started day keeps the delivery players had (docs/CONTENT.md, Deliveries).
  const started = startedQuestionIds(schedule, now);
  for (const q of questions) {
    const score = rate(q, questions)?.score;
    if (started.has(q.id) || score === undefined || !isDelivery(q.delivery)) continue;
    const band = bandFor(score);
    if (bandOf(q.delivery) !== band) {
      errors.push(
        `${q.id}: difficulty ${score} needs one of ${band.deliveries.join(", ")}, not ${q.delivery}`,
      );
    }
  }
  return errors;
}

/** Checks the verify and rank steps ran and the stored tiers match the computed ones. */
export function validateContent(q: Question): string[] {
  const errors: string[] = [];
  for (const a of q.answers) {
    if (!a.verified?.wiki || !ISO_DATE.test(a.verified.date ?? "")) {
      errors.push(`${q.id}: "${a.name}" is not verified (run npm run content:verify)`);
    } else if (a.verified.key !== verificationKey(q, a)) {
      errors.push(
        `${q.id}: "${a.name}" changed since it was verified (run npm run content:verify)`,
      );
    }
    const measure = q.popularity === "mentions" ? a.mentions : a.views;
    if (typeof measure !== "number") {
      errors.push(
        `${q.id}: "${a.name}" has no ${q.popularity ?? "views"} (run npm run content:rank)`,
      );
    }
  }
  if (errors.length) return errors;
  const tiers = computeTiers(q);
  for (const a of q.answers) {
    if (tiers.get(a.name) !== a.tier) {
      errors.push(
        `${q.id}: "${a.name}" is ${a.tier} but ranks as ${tiers.get(a.name)} (run npm run content:rank)`,
      );
    }
  }
  return errors;
}

/** Ties a verification to what was checked: changing the answer or sources invalidates it. */
export function verificationKey(q: Question, a: Answer): string {
  const checked: unknown[] = [a.name, a.aliases ?? [], a.wiki ?? null, q.sources];
  // Added only when present, so questions without a query keep their keys.
  if (q.cricsheet) checked.push(q.cricsheet, a.cricsheet ?? null);
  // A hand-set figure is part of what was checked.
  if (a.missingFromCricsheet) checked.push(a.missingFromCricsheet, a.values ?? null);
  return hash(JSON.stringify(checked)).toString(36);
}
