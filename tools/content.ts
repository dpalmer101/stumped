/**
 * Content pipeline: draft → verify → rank → schedule. See docs/CONTENT.md.
 * Usage: npm run content:<draft|gaps|import|spellings|verify|rank|report|schedule> -- [ids or file names]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { assignDeliveries, bandFor, bandOf } from "../src/engine/delivery";
import { appendDays, startedQuestionIds } from "../src/engine/locks";
import { answerKeys, entity, generatedForms, normalise, words } from "../src/engine/match";
import { computeTiers, guesses, guessStats, measured, rarityScores } from "../src/engine/rarity";
import { type Rated, rate } from "../src/engine/rating";
import { allocate, isBroader, REUSE_AFTER_DAYS } from "../src/engine/schedule";
import { sharedFor, withShared } from "../src/engine/spellings";
import { type Answer, BALLS_PER_INNINGS, type Question, type Schedule } from "../src/engine/types";
import { validateContent, validateQuestion, verificationKey } from "../src/engine/validate";
import {
  fetchCricsheet,
  nameFromTitle,
  person,
  queryAnswers,
  queryProblems,
  wikipediaArticles,
} from "./cricsheet";
import { checkPushed, checkSpellings, lock, readShared } from "./days";
import { draft } from "./draft";
import { checkFreeHits, verifyFreeHits } from "./free-hit";
import { promptIssues } from "./prompts";
import { API, getJson, parsePage, titleFromUrl } from "./wiki";

const DATA = "src/data";
const POOL = join(DATA, "questions");
const SCHEDULE = join(DATA, "schedule.json");
const REPORTS = "content-reports";
const today = new Date().toISOString().slice(0, 10);

type PoolFile = { file: string; questions: Question[] };

function readPool(): PoolFile[] {
  return readdirSync(POOL)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({
      file: join(POOL, f),
      questions: JSON.parse(readFileSync(join(POOL, f), "utf8")) as Question[],
    }));
}

function writeJson(file: string, data: unknown) {
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

/** Pool questions named on the command line by id or file name (without .json); all if none. */
function* selected(): Generator<{ pf: PoolFile; q: Question }> {
  const names = process.argv.slice(3).filter((a) => !a.startsWith("--"));
  for (const pf of readPool()) {
    for (const q of pf.questions) {
      if (!names.length || names.includes(q.id) || names.includes(basename(pf.file, ".json"))) {
        yield { pf, q };
      }
    }
  }
}

interface SourcePage {
  title: string;
  /** Normalised titles of the articles the page links to. */
  links: Set<string>;
  /** Link titles as written, for the completeness report. */
  linkTitles: string[];
  /** Normalised text (no spaces), for counting mentions. */
  text: string;
  /** Space-separated words with a space at each end, for whole-word matching. */
  wordText: string;
}
const sourceCache = new Map<string, SourcePage>();

async function sourcePage(url: string): Promise<SourcePage> {
  const cached = sourceCache.get(url);
  if (cached) return cached;
  const { html, links } = await parsePage(url);
  const plain = html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
  const articleLinks = links.filter((t) => !t.includes(":"));
  const page: SourcePage = {
    title: titleFromUrl(url),
    links: new Set(articleLinks.map(normalise)),
    linkTitles: articleLinks,
    text: normalise(plain),
    wordText: ` ${words(plain).join(" ")} `,
  };
  sourceCache.set(url, page);
  return page;
}

interface Resolved {
  title: string;
  missing: boolean;
  disambiguation: boolean;
}

/** Resolve titles in batches of 50, following redirects. */
async function resolveTitles(titles: string[]): Promise<Map<string, Resolved>> {
  const out = new Map<string, Resolved>();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const params = new URLSearchParams({
      action: "query",
      titles: batch.join("|"),
      redirects: "1",
      prop: "pageprops",
      ppprop: "disambiguation",
      format: "json",
      formatversion: "2",
    });
    const data = await getJson<{
      query: {
        normalized?: { from: string; to: string }[];
        redirects?: { from: string; to: string }[];
        pages: { title: string; missing?: boolean; pageprops?: { disambiguation?: string } }[];
      };
    }>(`${API}?${params}`);
    const norm = new Map((data.query.normalized ?? []).map((n) => [n.from, n.to]));
    const redirect = new Map((data.query.redirects ?? []).map((r) => [r.from, r.to]));
    const pages = new Map(data.query.pages.map((p) => [p.title, p]));
    for (const t of batch) {
      const n = norm.get(t) ?? t;
      const final = redirect.get(n) ?? n;
      const page = pages.get(final);
      out.set(t, {
        title: final,
        missing: !page || !!page.missing,
        disambiguation: page?.pageprops?.disambiguation !== undefined,
      });
    }
  }
  return out;
}

async function search(text: string): Promise<string[]> {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: text,
    srlimit: "3",
    format: "json",
    formatversion: "2",
  });
  const data = await getJson<{ query: { search: { title: string }[] } }>(`${API}?${params}`);
  return data.query.search.map((r) => r.title);
}

/** Recently renamed articles: the year's views are still counted under the old title. */
const RENAMED: Record<string, string> = {
  "Arbab Niaz Cricket Stadium": "Imran Khan Cricket Stadium",
};

async function monthlyViews(title: string): Promise<number> {
  const before = RENAMED[title];
  return (await titleViews(title)) + (before ? await titleViews(before) : 0);
}

async function titleViews(title: string): Promise<number> {
  const end = new Date();
  end.setUTCDate(1);
  const start = new Date(end);
  start.setUTCFullYear(end.getUTCFullYear() - 1);
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}0100`;
  const article = encodeURIComponent(title.split("#")[0]?.replace(/ /g, "_") ?? title);
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/user/${article}/monthly/${fmt(start)}/${fmt(end)}`;
  try {
    const data = await getJson<{ items: { views: number }[] }>(url);
    return data.items.reduce((sum, i) => sum + i.views, 0);
  } catch (e) {
    if (String(e).includes("404")) return 0;
    throw e;
  }
}

/** Wikipedia URLs in free text; keeps balanced brackets such as "(cricket)". */
function wikiUrls(text: string): string[] {
  return (text.match(/https:\/\/en\.wikipedia\.org\/wiki\/\S+/g) ?? []).map((u) => {
    let url = u.replace(/[,;.]+$/, "");
    while ((url.match(/\)/g) ?? []).length > (url.match(/\(/g) ?? []).length)
      url = url.slice(0, -1);
    return url;
  });
}

/** Convert an old-style day file ({ days: Question[][] } with `source`) into a pool file. */
function importDays(file: string) {
  const old = JSON.parse(readFileSync(file, "utf8")) as {
    days: (Question & { source?: string })[][];
  };
  const questions = old.days.flat().map(({ source, ...q }) => ({
    ...q,
    tags: q.tags ?? [],
    sources: q.sources ?? wikiUrls(source ?? ""),
  }));
  const out = join(POOL, basename(file));
  if (existsSync(out) && !process.argv.includes("--force")) {
    throw new Error(
      `${out} already exists and may hold verify/rank results; pass --force to replace it`,
    );
  }
  writeJson(out, questions);
  console.log(
    `Imported ${questions.length} questions into ${out}. Add tags and difficulty ratings, then verify.`,
  );
}

/** Articles the sources link to that aren't answers: a person skims these for missing answers. */
function writeCompletenessReport(q: Question, pages: SourcePage[]) {
  const covered = new Set(
    q.answers.flatMap((a) => [normalise(a.verified?.wiki ?? ""), ...answerKeys(a)]),
  );
  const others = [...new Set(pages.flatMap((p) => p.linkTitles))].filter(
    (t) => !covered.has(normalise(t)),
  );
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(
    join(REPORTS, `${q.id}.txt`),
    `Linked from the sources but not an answer (check for anything missing):\n${others.join("\n")}\n`,
  );
}

/** Records (or clears) an answer's article, noting which one its views came from if that changes. */
function setVerified(a: Answer, verified?: NonNullable<Answer["verified"]>) {
  const from = a.viewsFrom ?? a.verified?.wiki;
  if (a.views !== undefined && from && from !== verified?.wiki) a.viewsFrom = from;
  else delete a.viewsFrom;
  if (verified) a.verified = verified;
  else delete a.verified;
}

async function verify() {
  let failures = 0;
  for (const { pf, q } of selected()) {
    const upToDate = q.answers.every((a) => a.verified?.key === verificationKey(q, a));
    if (!process.argv.includes("--recheck") && upToDate) {
      console.log(`✓ ${q.id} (already verified; --recheck to check again)`);
      continue;
    }
    if (q.cricsheet) {
      failures += await verifyCricsheet(q);
      writeJson(pf.file, pf.questions);
      continue;
    }
    const pages: SourcePage[] = [];
    const badSources: string[] = [];
    for (const url of q.sources) {
      try {
        pages.push(await sourcePage(url));
      } catch (e) {
        badSources.push(e instanceof Error ? e.message : String(e));
      }
    }
    if (badSources.length || !pages.length) {
      failures += 1;
      console.log(`✗ ${q.id}: bad source(s)`);
      for (const b of badSources) console.log(`    - ${b}`);
      continue;
    }
    const candidates = (a: Answer) =>
      a.wiki
        ? [a.wiki]
        : q.answerType === "player"
          ? [a.name, `${a.name} (cricketer)`]
          : [a.name, `${a.name} (cricket ground)`, `${a.name} cricket team`];
    const resolved = await resolveTitles([...new Set(q.answers.flatMap(candidates))]);
    const problems: string[] = [];
    const articles = new Map<string, string[]>();
    // Evidence is the name and real aliases, never listed misspellings.
    // One-word shared aliases ("Jamaica", "Hanif") turn up in sources that mean something else.
    const full = withShared(q, readShared()).answers;
    const named = (a: Answer) =>
      [
        a.name,
        ...(a.aliases ?? []),
        ...(full[q.answers.indexOf(a)]?.aliases ?? []).filter((x) => /\S\s+\S/.test(x)),
      ]
        .map((n) => words(n).join(" "))
        .filter((n) => n.length >= 3);

    for (const a of q.answers) {
      const key = verificationKey(q, a);
      const stamp = (wiki: string) => {
        setVerified(a, { wiki, date: today, key });
        articles.set(wiki, [...(articles.get(wiki) ?? []), a.name]);
      };
      // The article must be one a source actually links to, so a same-named article on
      // something else (the landform "Gully") can't stand in for the right one. Sources often
      // link through a redirect, so the title as written counts as well as its target.
      const linked = candidates(a)
        .map((t) => ({ t, r: resolved.get(t) }))
        .find(
          ({ t, r }) =>
            r &&
            !r.missing &&
            !r.disambiguation &&
            // A small ground's name often redirects to its national side, whose views aren't its own.
            !(q.answerType === "ground" && r.title.endsWith(" cricket team")) &&
            !r.title.startsWith("List of ") &&
            pages.some((p) => p.links.has(normalise(r.title)) || p.links.has(normalise(t))),
        )?.r;
      if (linked) {
        stamp(linked.title);
        continue;
      }
      // Concepts (positions, deliveries, kit) often have no article of their own; being named,
      // as whole words, on a source page is still verifiable on Wikipedia.
      const mentionedIn = pages.find((p) => named(a).some((n) => p.wordText.includes(` ${n} `)));
      if (mentionedIn) {
        // Named but linked some other way: the article the author chose still says how well known
        // a player or ground is, which the list's own views don't.
        const chosen = a.wiki ? resolved.get(a.wiki) : undefined;
        const own =
          chosen &&
          (q.answerType === "player" || q.answerType === "ground") &&
          !chosen.missing &&
          !chosen.disambiguation &&
          !/^List of | cricket team$/.test(chosen.title);
        stamp(own ? chosen.title : mentionedIn.title);
        continue;
      }
      const hints = await search(`${a.name} cricket`);
      problems.push(
        `"${a.name}" isn't linked or named in the sources: set "wiki", add an alias or source, or drop it (try: ${hints.join(" | ")})`,
      );
      setVerified(a);
    }
    writeCompletenessReport(q, pages);
    for (const [title, names] of articles) {
      if (names.length > 1)
        console.log(
          `  ! ${q.id}: ${names.join(", ")} share the article "${title}"; ranking will use mentions in the sources instead of page views`,
        );
    }
    failures += problems.length;
    console.log(
      `${problems.length ? "✗" : "✓"} ${q.id} (${q.answers.length - problems.length}/${q.answers.length} verified)`,
    );
    for (const p of problems) console.log(`    - ${p}`);
    writeJson(pf.file, pf.questions);
  }
  console.log(failures ? `\n${failures} answers need attention.` : "\nAll answers verified.");
  if (failures) process.exitCode = 1;
}

/** Lists prompts to simplify: long, bracketed caveats, several "or"s, long lists. */
function prompts() {
  let n = 0;
  for (const { q } of selected()) {
    const issues = promptIssues(q.prompt);
    if (!issues.length) continue;
    n++;
    console.log(`${q.id}: ${issues.join(", ")}\n    ${q.prompt}`);
  }
  console.log(
    n ? `\n${n} prompt(s) to simplify (docs/CONTENT.md, Simplify).` : "All prompts are simple.",
  );
}

/** Of these article titles, those in a category with "cricket" in its name. */
async function cricketTitles(titles: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < titles.length; i += 10) {
    let cont: Record<string, string> = {};
    do {
      const params = new URLSearchParams({
        action: "query",
        titles: titles.slice(i, i + 10).join("|"),
        prop: "categories",
        cllimit: "max",
        format: "json",
        formatversion: "2",
        ...cont,
      });
      const data = await getJson<{
        continue?: Record<string, string>;
        query: { pages: { title: string; categories?: { title: string }[] }[] };
      }>(`${API}?${params}`);
      for (const p of data.query.pages)
        if (p.categories?.some((c) => /cricket/i.test(c.title))) out.add(p.title);
      cont = data.continue ?? {};
    } while (Object.keys(cont).length);
  }
  return out;
}

/** Likely article titles for a Cricsheet team name, best first. */
// Cricsheet names that differ from the start of their Wikipedia titles.
const WIKI_TEAM_NAMES: Record<string, string> = { "United States of America": "United States" };

function teamTitles(cricsheetName: string, q: NonNullable<Question["cricsheet"]>): string[] {
  const name = WIKI_TEAM_NAMES[cricsheetName] ?? cricsheetName;
  const women = q.gender === "female";
  const national = women
    ? [`${name} women's national cricket team`, `${name} women's cricket team`]
    : [`${name} national cricket team`, `${name} cricket team`];
  // Never fall back to the bare name for a women's side: it's usually the men's club.
  const club = women
    ? [
        `${name} (WPL)`,
        `${name} (WBBL)`,
        `${name} (women)`,
        `${name} Women`,
        `${name} women's cricket team`,
      ]
    : [
        `${name} County Cricket Club`,
        `${name} (cricket team)`,
        `${name} (cricket)`,
        `${name} cricket team`,
        name,
      ];
  if (q.teamType === "international") return national;
  return q.teamType === "club" ? club : [...national, ...club];
}

/** The Wikipedia article for each team name: the first likely title that is a cricket article. */
async function teamArticles(
  names: string[],
  q: NonNullable<Question["cricsheet"]>,
): Promise<Map<string, string>> {
  const tries = names.map((n) => [n, teamTitles(n, q)] as const);
  const resolved = await resolveTitles([...new Set(tries.flatMap(([, t]) => t))]);
  const real = (t: string) => {
    const r = resolved.get(t);
    return r && !r.missing && !r.disambiguation ? r.title : undefined;
  };
  const cricket = await cricketTitles([
    ...new Set(tries.flatMap(([, t]) => t.map(real)).filter((t): t is string => !!t)),
  ]);
  const out = new Map<string, string>();
  for (const [n, titles] of tries) {
    const hit = titles.map(real).find((t) => t && cricket.has(t));
    if (hit) out.set(n, hit);
  }
  return out;
}

/**
 * A Cricsheet question's answers must be exactly the players its query finds, each with a
 * Wikipedia article to rank by. Returns the number of problems.
 */
async function verifyCricsheet(q: Question): Promise<number> {
  const query = q.cricsheet as NonNullable<Question["cricsheet"]>;
  const problems = queryProblems(query);
  const result = queryAnswers(query);
  const listed = new Set(q.answers.map((a) => (a.missingFromCricsheet ? a.name : a.cricsheet)));
  for (const id of result.keys()) {
    if (!listed.has(id))
      problems.push(
        `${person(id)?.name ?? id} qualifies but isn't an answer (run npm run content:cricsheet -- ${q.id})`,
      );
  }
  const title = (a: Answer) => a.wiki ?? a.name;
  const resolved = await resolveTitles([...new Set(q.answers.map(title))]);
  // A team's name alone can be a place's article ("Surrey"), so it must be about cricket.
  const cricket =
    query.by === "team"
      ? await cricketTitles([...resolved.values()].filter((r) => !r.missing).map((r) => r.title))
      : undefined;
  // A hand-added answer must still meet the query, by its own figure.
  const qualifyProblem = (a: Answer) => {
    if (!a.missingFromCricsheet)
      return a.cricsheet && result.has(a.cricsheet)
        ? null
        : "doesn't qualify in the Cricsheet data";
    if (result.has(a.name)) return "is now in the Cricsheet data: drop missingFromCricsheet";
    if (q.metrics?.length === 1 && !((a.values?.[0] ?? Number.NaN) >= query.min))
      return `has a hand-set figure under ${query.min}`;
    return null;
  };
  const queryOk = !problems.length;
  for (const a of q.answers) {
    const r = resolved.get(title(a));
    const unqualified = qualifyProblem(a);
    if (unqualified) {
      problems.push(`"${a.name}" ${unqualified}`);
    } else if (!r || r.missing || r.disambiguation || (cricket && !cricket.has(r.title))) {
      problems.push(
        `"${a.name}" has no Wikipedia cricket article to rank by: set "wiki" or drop it`,
      );
    } else if (queryOk) {
      setVerified(a, { wiki: r.title, date: today, key: verificationKey(q, a) });
      continue;
    }
    setVerified(a);
  }
  if (!queryOk) for (const a of q.answers) setVerified(a);
  console.log(
    `${problems.length ? "✗" : "✓"} ${q.id} (${q.answers.filter((a) => a.verified).length}/${q.answers.length} verified against Cricsheet)`,
  );
  for (const p of problems) console.log(`    - ${p}`);
  return problems.length;
}

/** Fills a Cricsheet question's answers from its query, keeping the answers already there. */
async function cricsheetAnswers() {
  for (const { pf, q } of selected()) {
    if (!q.cricsheet) continue;
    for (const p of queryProblems(q.cricsheet)) console.log(`  ! ${q.id}: ${p}`);
    const result = queryAnswers(q.cricsheet);
    const kept = q.answers.filter(
      (a) => a.missingFromCricsheet || (a.cricsheet && result.has(a.cricsheet)),
    );
    for (const a of q.answers.filter((x) => !kept.includes(x)))
      console.log(`  - ${q.id}: dropped "${a.name}" (doesn't qualify)`);
    const have = new Set(kept.map((a) => (a.missingFromCricsheet ? a.name : a.cricsheet)));
    const fresh = [...result.keys()].filter((id) => !have.has(id));
    const byTeam = q.cricsheet.by === "team";
    const articles = byTeam
      ? await teamArticles(fresh, q.cricsheet)
      : await wikipediaArticles(fresh);
    const added: Answer[] = [];
    for (const id of fresh) {
      const article = articles.get(id);
      if (!article) {
        console.log(
          `  ! ${q.id}: no Wikipedia article found for ${person(id)?.name ?? id} (${id}): add the answer by hand with "wiki", or change the question`,
        );
        continue;
      }
      // A team keeps its Cricsheet name ("Australia", not "Australia national cricket team").
      const name = byTeam ? id : nameFromTitle(article);
      added.push({ name, ...(name === article ? {} : { wiki: article }), cricsheet: id } as Answer);
    }
    const sameArticle = new Map<string, string[]>();
    for (const a of [...kept, ...added]) {
      const w = a.wiki ?? a.name;
      sameArticle.set(w, [...(sameArticle.get(w) ?? []), a.cricsheet ?? a.name]);
    }
    for (const [w, ids] of sameArticle)
      if (ids.length > 1)
        console.log(`  ! ${q.id}: ${ids.join(", ")} are all ${w}: map old names with "renamed"`);
    q.answers = [...kept, ...added];
    // Only a single metric can be the query's stat; others are filled by hand.
    if (q.metrics?.length === 1) {
      for (const a of q.answers)
        if (!a.missingFromCricsheet) a.values = [result.get(a.cricsheet ?? "") ?? 0];
    } else if (q.metrics?.length)
      console.log(`  ! ${q.id}: several metrics, so values left as they are`);
    console.log(`✓ ${q.id}: ${q.answers.length} answers (${added.length} new)`);
    writeJson(pf.file, pf.questions);
  }
}

/** True when at least a third of the answers verify against the same article. */
function sharesArticles(q: Question): boolean {
  const counts = new Map<string, number>();
  for (const a of q.answers) {
    const w = a.verified?.wiki ?? "";
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return Math.max(...counts.values()) >= q.answers.length / 3;
}

function countMentions(text: string, keys: string[]): number {
  let total = 0;
  for (const k of new Set(keys.filter((x) => x.length >= 3))) total += text.split(k).length - 1;
  return total;
}

/** Page views already in the bank, by article: Wikimedia allows only about 10 lookups a minute. */
function knownViews(): Map<string, number> {
  const known = new Map<string, number>();
  if (process.argv.includes("--fresh")) return known;
  const doubtful = new Set<string>();
  for (const q of readPool().flatMap((pf) => pf.questions)) {
    if (q.popularity === "mentions") continue;
    for (const a of q.answers) {
      const from = a.viewsFrom ?? a.verified?.wiki;
      if (!from || a.views === undefined) continue;
      const other = known.get(from);
      // Figures drift by the month, but this far apart one belongs to another article.
      if (other !== undefined && Math.max(other, a.views) > 2 * Math.min(other, a.views))
        doubtful.add(from);
      known.set(from, a.views);
    }
  }
  for (const article of doubtful) known.delete(article);
  return known;
}

/** Questions on started days: their tiers are locked (docs/CONTENT.md, Locked days). */
function startedIds(): Set<string> {
  const schedule = JSON.parse(readFileSync(SCHEDULE, "utf8")) as Schedule;
  return startedQuestionIds(schedule, new Date());
}

/** Stores each answer's `guess` against the rest of the bank, then the tiers. */
function setTiers(q: Question, stats: ReturnType<typeof guessStats>) {
  const shares = guesses(q, stats);
  for (const a of q.answers) {
    const guess = shares.get(a.name) ?? 0;
    if (guess) a.guess = guess;
    else delete a.guess;
  }
  const tiers = computeTiers(q);
  for (const a of q.answers) a.tier = tiers.get(a.name) ?? a.tier;
}

async function rank() {
  const known = knownViews();
  const started = startedIds();
  for (const { pf, q } of selected()) {
    if (started.has(q.id)) {
      console.log(`- ${q.id}: on a started day, tiers locked`);
      continue;
    }
    const unverified = q.answers.filter((a) => !a.verified);
    if (unverified.length) {
      console.log(`✗ ${q.id}: verify first (${unverified.length} unverified)`);
      process.exitCode = 1;
      continue;
    }
    if (sharesArticles(q)) {
      // Page views can't tell answers apart that live on one article; how often the sources
      // mention each term is the next best measure of how well known it is.
      const pages: SourcePage[] = [];
      for (const url of q.sources) pages.push(await sourcePage(url));
      q.popularity = "mentions";
      const full = withShared(q, readShared()).answers;
      q.answers.forEach((a, i) => {
        const keys = answerKeys(full[i] ?? a);
        a.mentions = pages.reduce((sum, p) => sum + countMentions(p.text, keys), 0);
        delete a.views;
        delete a.viewsFrom;
      });
    } else {
      delete q.popularity;
      for (const a of q.answers) {
        const article = a.verified?.wiki ?? a.name;
        const views = known.get(article) ?? (await monthlyViews(article));
        known.set(article, views);
        a.views = views;
        delete a.viewsFrom;
      }
    }
    // Read afresh: earlier questions in this run may have new views.
    setTiers(q, guessStats(readPool().flatMap((p) => p.questions)));
    console.log(`✓ ${q.id}`);
    writeJson(pf.file, pf.questions);
  }
}

/**
 * Recomputes guesses and tiers from stored views for every ranked question not on a started
 * day, with no lookups. Run after adding questions, which can change other answers' guesses.
 */
function retier() {
  const pool = readPool();
  const stats = guessStats(pool.flatMap((pf) => pf.questions));
  const started = startedIds();
  let changed = 0;
  for (const pf of pool) {
    for (const q of pf.questions) {
      if (started.has(q.id) || !measured(q)) continue;
      const before = q.answers.map((a) => `${a.tier}${a.guess ?? ""}`).join();
      setTiers(q, stats);
      if (q.answers.map((a) => `${a.tier}${a.guess ?? ""}`).join() !== before) {
        changed++;
        console.log(`✓ ${q.id}`);
      }
    }
    writeJson(pf.file, pf.questions);
  }
  console.log(`\n${changed} question(s) changed.`);
}

const describeRating = (r: Rated | null) =>
  r
    ? `difficulty ${r.score}/10 (${Object.entries(r.factors)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ")}${r.women ? `, women's +${r.women}` : ""})`
    : "difficulty not rated: add rating.recency, rating.breadth and rating.conditions";

function report() {
  const bank = readPool().flatMap((pf) => pf.questions);
  for (const { q } of selected()) {
    console.log(`\n${q.id}: ${q.prompt}`);
    console.log(`  ${describeRating(rate(q, bank))}`);
    const rows = rarityScores(q).sort((a, b) => b.score - a.score);
    const byName = new Map(q.answers.map((a) => [a.name, a]));
    for (const r of rows) {
      const a = byName.get(r.name);
      const spec = `${r.specific === null ? "" : ` specific ${r.specific.toFixed(2)}`}${r.guess ? ` guess ${r.guess.toFixed(2)}` : ""}`;
      console.log(
        `  ${(a?.tier ?? "").padEnd(6)} ${r.score.toFixed(2)}  ${r.name}  (${q.popularity === "mentions" ? `mentions ${a?.mentions ?? "?"}` : `views ${a?.views ?? "?"}`}, general ${r.general.toFixed(2)}${spec}${a?.override ? `, override: ${a.override.reason}` : ""})`,
      );
    }
  }
}

/** Every form each answer accepts, so the author can spot missing short names and misspellings. */
function spellings() {
  const shared = readShared();
  for (const { q: written } of selected()) {
    const q = withShared(written, shared);
    console.log(`\n${q.id}: ${q.prompt}`);
    const generated = generatedForms(q);
    for (const a of q.answers) {
      const auto = [...generated].filter(([, owner]) => owner === a).map(([f]) => f);
      const extra = [...(a.aliases ?? []), ...(a.misspellings ?? [])];
      const flag = extra.length || auto.length ? "" : "  <- name only";
      console.log(
        `  ${a.name}: aliases [${(a.aliases ?? []).join(", ")}] misspellings [${(a.misspellings ?? []).join(", ")}] auto [${auto.join(", ")}]${flag}`,
      );
      if (Object.hasOwn(shared, entity(a)) && !sharedFor(a, shared))
        console.log(`    "${entity(a)}" is in spellings.json, but not under this name`);
    }
  }
}

function schedule() {
  const current = JSON.parse(readFileSync(SCHEDULE, "utf8")) as Schedule;
  const pool = readPool().flatMap((pf) => pf.questions);
  const byId = new Map(pool.map((q) => [q.id, q]));
  const history = current.days.map((d) => d.map((id) => byId.get(id) as Question));
  const broken = pool.flatMap(validateQuestion);
  if (broken.length) throw new Error(`Fix these first:\n${broken.join("\n")}`);
  // --ranked-only: schedule from questions that have finished verify and rank, while the rest run.
  const rankedOnly = process.argv.includes("--ranked-only");
  const eligible = pool.filter((q) => !rankedOnly || validateContent(q).length === 0);
  const unused = eligible.filter((q) => !current.days.flat().includes(q.id));
  const count = Number(
    process.argv.find((a) => a.startsWith("--days="))?.split("=")[1] ??
      Math.floor(unused.length / BALLS_PER_INNINGS),
  );
  // Offer only questions that could go on one of the new days: the allocator spreads the first
  // broader questions it's given one per day, and a question it can't re-use yet wastes that slot.
  const lastDay = new Map(current.days.flatMap((d, i) => d.map((id) => [id, i] as const)));
  const lastNewDay = current.days.length + count - 1;
  const usable = eligible.filter((q) => {
    const prev = lastDay.get(q.id);
    return prev === undefined || lastNewDay - prev >= REUSE_AFTER_DAYS;
  });
  const days = allocate(usable, count, history);
  const extended = appendDays(
    current,
    days.map((d) => d.map((q) => q.id)),
    new Date(),
  );
  const before = readFileSync(SCHEDULE, "utf8");
  writeJson(SCHEDULE, extended);
  try {
    lock();
  } catch (e) {
    writeFileSync(SCHEDULE, before);
    throw e;
  }
  days.forEach((d, i) => {
    console.log(`Day ${current.days.length + i + 1}:`);
    for (const q of d)
      console.log(`  ${q.answerType.padEnd(10)} [${q.tags.join(", ")}] ${q.prompt}`);
  });
}

/** What the unused pool can still fill, and which answer types to write next. */
function gaps() {
  const current = JSON.parse(readFileSync(SCHEDULE, "utf8")) as Schedule;
  const pool = readPool().flatMap((pf) => pf.questions);
  const byId = new Map(pool.map((q) => [q.id, q]));
  const history = current.days.map((d) => d.map((id) => byId.get(id) as Question));
  const scheduled = new Set(current.days.flat());
  // Only questions content:schedule would accept, and no re-use: this counts new material.
  const unused = pool.filter((q) => !scheduled.has(q.id) && !validateQuestion(q).length);
  let fits = 0;
  for (let n = 1; n <= Math.floor(unused.length / BALLS_PER_INNINGS); n++) {
    try {
      allocate(unused, n, history);
      fits = n;
    } catch {
      break;
    }
  }
  const types: Question["answerType"][] = [
    "player",
    "country",
    "county",
    "team",
    "tournament",
    "position",
    "ground",
    "other",
  ];
  console.log(`Unused questions: ${unused.length}. New days they can fill: ${fits}.\n`);
  console.log("Unused by answer type (a day takes at most 3 players and 1 of each other type):");
  for (const t of types) {
    const n = unused.filter((q) => q.answerType === t).length;
    console.log(`  ${t.padEnd(10)} ${String(n).padStart(3)}${n === 0 ? "  <- none waiting" : ""}`);
  }
  const general = unused.filter((q) => q.tags.includes("general")).length;
  const broader = unused.filter(isBroader).length;
  console.log(`\n  general knowledge ${general} (max 2 a day)`);
  console.log(`  beyond men's internationals ${broader} (at least 1 a day)`);
  console.log(`\nDifficulty, whole bank:  ${spread(pool, pool)}`);
  console.log(`Difficulty, unused:      ${spread(unused, pool)}`);
  console.log("\nPick the next themes from docs/THEMES.md for the types that are short.");
}

/** How many questions are easy (1–3), medium (4–7) and hard (8–10), and how many aren't rated. */
function spread(qs: Question[], bank: Question[]): string {
  const scores = qs.map((q) => rate(q, bank)?.score);
  const count = (lo: number, hi: number) =>
    scores.filter((s) => s !== undefined && s >= lo && s <= hi).length;
  const unrated = scores.filter((s) => s === undefined).length;
  return `easy ${count(1, 3)}, medium ${count(4, 7)}, hard ${count(8, 10)}${unrated ? `, not rated ${unrated}` : ""}`;
}

/** Every question's 1–10 difficulty, easiest first, with the days it's scheduled on. */
function difficultyReport() {
  const current = JSON.parse(readFileSync(SCHEDULE, "utf8")) as Schedule;
  const bank = readPool().flatMap((pf) => pf.questions);
  const days = new Map<string, number[]>();
  current.days.forEach((d, i) => {
    for (const id of d) days.set(id, [...(days.get(id) ?? []), i + 1]);
  });
  const rows = bank
    .map((q) => ({ q, r: rate(q, bank) }))
    .sort((a, b) => (a.r?.score ?? 99) - (b.r?.score ?? 99) || a.q.id.localeCompare(b.q.id));
  for (const { q, r } of rows) {
    const on = days.get(q.id);
    console.log(
      `${String(r?.score ?? "?").padStart(2)}  ${q.id}  ${on ? `day ${on.join(", ")}` : "unused"}\n    ${describeRating(r)}`,
    );
  }
  console.log("\nAverage difficulty per day:");
  current.days.forEach((d, i) => {
    const scores = d.map((id) => rate(bank.find((q) => q.id === id) as Question, bank)?.score);
    const rated = scores.filter((s): s is number => s !== undefined);
    const avg = rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : "?";
    console.log(
      `  day ${String(i + 1).padStart(2)}  ${avg}  [${scores.map((s) => s ?? "?").join(", ")}]`,
    );
  });
  console.log(`\n${spread(bank, bank)}`);
}

/**
 * Gives every question without a delivery one from its difficulty band, and replaces any that's
 * drifted out of its band, except on started days (docs/CONTENT.md, Deliveries).
 */
function deliveries() {
  const current = JSON.parse(readFileSync(SCHEDULE, "utf8")) as Schedule;
  const pool = readPool();
  const bank = pool.flatMap((pf) => pf.questions);
  const dayOf = new Map<string, number>();
  current.days.forEach((d, i) => {
    for (const id of d) if (!dayOf.has(id)) dayOf.set(id, i);
  });
  const unrated = bank.filter((q) => !q.delivery && !q.rating).map((q) => q.id);
  if (unrated.length) console.log(`Not rated, so skipped: ${unrated.join(", ")}`);
  // Scheduled days first, in ball order, so a day's balls vary; then the unused questions.
  const order = [...current.days.flat(), ...bank.map((q) => q.id)];
  const byId = new Map(bank.map((q) => [q.id, q]));
  const started = startedQuestionIds(current, new Date());
  const rows = [...new Set(order)].flatMap((id) => {
    const q = byId.get(id);
    const r = q && rate(q, bank);
    if (!q || !r) return [];
    const drifted = q.delivery && !started.has(id) && bandOf(q.delivery) !== bandFor(r.score);
    if (drifted) console.log(`${q.id}: ${q.delivery} no longer fits difficulty ${r.score}`);
    const delivery = drifted ? undefined : q.delivery;
    return [{ id, delivery, score: r.score, day: dayOf.get(id) }];
  });
  const picked = assignDeliveries(rows);
  for (const pf of pool) {
    if (!pf.questions.some((q) => picked.has(q.id))) continue;
    pf.questions = pf.questions.map((q) => {
      const delivery = picked.get(q.id);
      if (!delivery) return q;
      console.log(`${delivery.padEnd(14)} ${q.id}`);
      // Straight after rating, as in docs/CONTENT.md, leaving the other fields where they are.
      const entries = Object.entries(q).filter(([k]) => k !== "delivery");
      const at = entries.findIndex(([k]) => k === "rating") + 1 || entries.length;
      entries.splice(at, 0, ["delivery", delivery]);
      return Object.fromEntries(entries) as Question;
    });
    writeJson(pf.file, pf.questions);
  }
  console.log(`\nGave ${picked.size} question(s) a delivery.`);
}

const command = process.argv[2];
const run: Record<string, () => unknown> = {
  import: () => importDays(process.argv[3] ?? ""),
  verify,
  rank,
  retier,
  report,
  spellings,
  schedule,
  draft,
  gaps,
  difficulty: difficultyReport,
  deliveries,
  cricsheet: cricsheetAnswers,
  prompts,
  "cricsheet-fetch": fetchCricsheet,
  lock: () => lock(),
  "free-hit": () => verifyFreeHits(),
  "check-pushed": async () => {
    await checkPushed(process.argv[3] || undefined);
    await checkSpellings(process.argv[3] || undefined);
    await checkFreeHits(process.argv[3] || undefined);
  },
};
const fn = command ? run[command] : undefined;
if (!fn) {
  console.log(
    "Usage: tsx tools/content.ts <draft ID URL…|gaps|import FILE|cricsheet-fetch|cricsheet [ids]|prompts [ids]|verify [ids]|rank [ids]|retier|report [ids]|difficulty|deliveries|spellings [ids]|schedule [--days=N]|lock|free-hit|check-pushed [url]>",
  );
  process.exitCode = 1;
} else {
  await fn();
}
