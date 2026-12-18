# Stumped: writing, verifying and scheduling questions

Every question goes through four steps: **write → verify → rank → schedule**. The tools for
steps 2–4 live in `tools/content.ts`. The unit tests refuse to pass if a question skipped a step,
so nothing unverified or unranked can ship.

```bash
npm run content:gaps       # before writing: which answer types the pool is short of
npm run content:draft      # step 1a: pull candidate answers from Wikipedia list pages
npm run content:spellings  # step 1b: review every form each answer accepts
npm run content:verify     # step 2: check every answer against Wikipedia
npm run content:rank       # step 3: work out rarity and set tiers
npm run content:retier     # re-work tiers of unstarted questions from stored views (no lookups)
npm run content:schedule   # step 4: allocate questions to days for variety
npm run content:report     # show each question's ranking and difficulty, to review tiers
npm run content:difficulty # every question's 1–10 difficulty, easiest first
npm run content:deliveries # give each question without a delivery one from its difficulty band
npm run content:dashboard  # export the bank for the dashboard (see Dashboard below)
npm test                   # the bank rules, run offline from the stored results
```

## 1. Write

**Audience:** aim slightly at UK-based fans who know English county cricket and international
cricket from the mid-1990s on. Answers can range further afield or further back, but nearly every
question should have at least a few answers that fan would know. A question about less familiar
cricket still fits if its answers are guessable from geography (cities, states, countries,
counties), with place names accepted (see Spellings).

**Mix:** about two-thirds of each batch of new questions is international cricket (men's or
women's: Tests, ODIs, T20Is, World Cups, records). Domestic and franchise questions are welcome but
make up the other third, with no more than a few from any one league (the IPL included). For
international stats, use Wikipedia's records lists where one fits the question, and Cricsheet for
the rest.

Questions live in `src/data/questions/*.json` as a flat pool. Older day-grouped files can be
converted with `npm run content:import -- <file>`. A question:

```jsonc
{
  "id": "eng-test-captains-1970-2024",
  "prompt": "Name a man who captained England in a men's Test between 1970 and 2024",
  "category": "England captains", // short label shown in play; unique within a day
  "answerType": "player", // player | country | county | team | tournament | position | ground | other
  "tags": ["men", "test", "england"], // see Variety below
  "sources": ["https://en.wikipedia.org/wiki/List_of_England_cricket_captains"],
  "metrics": [{ "label": "Tests as captain", "rarerWhen": "lower" }],
  "rating": { "recency": 1, "breadth": 2, "conditions": 0 }, // see Difficulty rating below
  "delivery": "Googly", // see Deliveries below
  "answers": [
    { "name": "Michael Vaughan", "values": [51] },
    { "name": "Mark Butcher", "wiki": "Mark Butcher", "values": [1] }
  ]
}
```

### Difficulty rating

Every question gets a difficulty from 1 (easy) to 10 (hard). Players never see the number, but it
picks the question's delivery (see Deliveries), which sets the ball's time. The scheduler still
balances days on fame (see Schedule). Seven factors each
score 0 (easier) to 2 (harder), and their total maps onto 1–10.

The writer judges three, in `rating`:

| Factor       | 0                                                                     | 1                                 | 2                  |
| ------------ | --------------------------------------------------------------------- | --------------------------------- | ------------------ |
| `recency`    | answers mostly from the last 10 years, or timeless (shots, positions) | a mix, or a long span             | mostly before 2000 |
| `breadth`    | many countries, competitions or kinds of thing to pick from           | a few                             | one narrow pool    |
| `conditions` | one simple condition                                                  | two (e.g. a country and a format) | three or more      |

Count each thing an answer must be, such as a country, a format, an achievement or "won the
final"; a date bound doesn't count. "An England man who scored a century on Test debut" has three.

The tools measure the other four:

- `answers`: 33 or more right answers is 0, 21–32 is 1, 20 is 2 (more to find is easier).
- `fame`: how little-known the best-known answers are, in thirds of the bank, comparing only
  questions measured the same way (page views or mentions).
- `guessable`: grounds, countries, counties, and teams that aren't franchises (national and
  domestic sides are named after places) are 0, as places can be guessed; players are 2 and the
  rest 1.
- `niche`: 1 for `domestic`, which fewer people follow.

Women's-only questions (`women` without `men`) then score 1 higher than the men's equivalent, and
women's player questions 2 higher: women's teams, grounds and countries can partly be guessed from
the men's game, but the players can't. The score tops out at 10.

`npm run content:difficulty` lists every question's score and factors, easiest first, with the
average for each scheduled day. `content:report` shows it per question and `content:gaps` shows
how many easy (1–3), medium (4–7) and hard (8–10) questions there are.

### Deliveries

Every question has a `delivery`, the ball the player faces, from its difficulty band. It's stored
on the question, not worked out in the game, so every player gets the same ball even as the bank
grows.

| Difficulty | Time | Deliveries                                                                                  |
| ---------- | ---- | ------------------------------------------------------------------------------------------- |
| 1–3        | 15 s | Fast ball                                                                                   |
| 4–5        | 20 s | Good length, Full toss, Outswinger, Inswinger, Off cutter, Leg cutter, Off-break, Leg-break |
| 6–7        | 20 s | Bouncer, Yorker, Reverse swing, Knuckle ball, Googly, Doosra, Flipper                       |
| 8–10       | 25 s | Slower ball                                                                                 |

- Only Fast ball and Slower ball change the time; the others are cosmetic. The 6–7 deliveries are
  rarer, trickier balls that signal a harder question.
- One name per delivery, in one band only. Don't add a second name for a ball already listed
  (no "Bumper" beside Bouncer, no "Wrong'un" beside Googly), and nothing called "slower" outside
  8–10.
- Pick any delivery from the band; `npm run content:deliveries` fills in missing ones, spreading
  the names out across the bank and avoiding repeats within a scheduled day.
- The fame factor is measured against the rest of the bank, so a question's score can drift into
  another band as questions are added. The bank tests check every question that isn't on a
  started day against its current band; when one fails, `npm run content:deliveries` replaces
  that delivery with one from the new band. A question on a started day keeps the delivery
  players had.

### Drafting from list pages

Pick a theme first. `npm run content:gaps` shows how many days the unused questions can fill and
which answer types are short, and [THEMES.md](THEMES.md) holds ideas with their source pages.

Then let the tool type the answers:

```bash
npm run content:draft -- <id> <wikipedia url…> [--type=ground] [--tables=1,3] [--column=Venue] [--value=Tests] [--lists]
```

It takes one answer per row from each "wikitable" on the pages (the name-like column, or the one
`--column` matches), or the first link of each list item with `--lists`. Every answer comes with
`wiki` set to the article the page links to, so it verifies first time. `--value` fills `values`
from a numeric column, for a metric. The table headers are printed so you can narrow it with
`--tables`. The draft goes to `content-drafts/<id>.json` (not committed): trim it, write the
prompt, category, tags and difficulty `rating`, add aliases, then move it into a batch file.

Rules for the question:

- **A closed set.** Choose a question with a fixed, listable set of 20–60 correct answers (16–60 for
  county questions) and list **all** of them. A correct answer that's missing counts as a miss for the player.
  Easy questions, where nearly any sensible guess is right, can go up to about 110 when a source
  keeps a complete list. Career milestones for one country ("10 Test matches for England") take
  everyone who qualifies, over 300 for some.
- **Squads.** One side's squad for one event has only 14–19 players, so set `"squad": true`, which
  lowers the minimum to 14. Anyone in the squad once the event began counts, replacements included.
  Reserves and players who pulled out beforehand don't. Wikipedia's squad pages list both, and miss some
  replacements, so compare with who played in the Cricsheet data and with Wikipedia's squad template
  for that team and event.
- **Bounded in time.** Anything that can change gets a date bound in the prompt ("before 2025"), so
  the answer set never goes stale. Use `asOf` only if a bound is impossible.
- **Wikipedia-backed.** `sources` are English Wikipedia pages that list the answers, usually a
  "List of …" article or the relevant section. Every answer must be checkable from them.
- **Career milestones for a country.** Wikipedia's "List of <country> … cricketers" pages carry each
  player's matches, runs and wickets, but each is correct only to its own date and some rows lag
  behind it. Add the Cricsheet matches since that date, and compare the figures near the cut-off with
  the player's own article: Cricsheet has no Afghanistan matches and few women's ones before 2019.
  If the prompt doesn't say men or women, list both.
- **Aliases** for the names players will really type: short names, old names, abbreviations,
  sponsor and non-sponsor names of grounds. Surname-only matching for players is automatic when the
  surname is unique within the question and no decoy shares it, so list a same-surname player
  who isn't an answer ("Sam Curran" next to "Tom Curran") as a decoy.
- **Real names are allowed in answers only.** Prompts, categories and the rest of the game stay
  free of brand names (see CRITERIA.md, Content and licensing).

### Cricsheet questions (stats)

For "players who reached a figure" questions (15+ wickets in IPL 2025, 100+ IPL sixes, a Test
average of 35+ in 2025), the answers can come from [Cricsheet](https://cricsheet.org)'s
ball-by-ball data instead of a Wikipedia list. Cricsheet data is under the
[Open Data Commons Attribution License](https://cricsheet.org/licensing/): Cricsheet must be
credited in the game: How to play links to it.

1. `npm run content:cricsheet-fetch` downloads every match and the people register into
   `.cache/cricsheet` and indexes them (a few minutes; re-run to pick up new matches).
2. Write the question with a `cricsheet` query instead of an answer list:

   ```json
   "cricsheet": {
     "matchTypes": ["T20"], "gender": "male", "competitions": ["Indian Premier League"],
     "from": "2025-01-01", "to": "2025-12-31", "stat": "wickets", "min": 15
   }
   ```

   For country, team or county answers, set `"by": "team"` (answerType `country`, `team` or
   `county`): the answers are the sides, and `stat` is one of `matches`, `wins`, `sixes`,
   `highestTotal` (best innings total) or `biggestWinRuns` (best win by runs; innings wins don't
   count). `wins` counts outright wins only: a tie settled by a super over or bowl-out is a tie, as
   in the record tables. Set `teamType`. `opponents` limits
   to matches against those sides ("countries that beat England in a Test"). A side renamed over
   the years needs `renamed` (`{ "Delhi Daredevils": "Delhi Capitals" }`); the fill command says
   when two names lead to one article. A team's answer keeps its Cricsheet name, and its article
   must be in a cricket category, so "Surrey" the county never stands in for the cricket club.

   For players, `stat` is one of `runs`, `wickets`, `average` (runs per dismissal; set `minInnings`),
   `hundreds`, `fiveWicketHauls`, `matches`, `sixes` or `playerOfMatch`. Filters: `matchTypes`
   (Cricsheet's Test, ODI, T20, IT20, ODM, MDM), `gender`, `teamType`, `competitions` (Cricsheet
   event names, exactly; a competition renamed for a sponsor needs every name, e.g. "NatWest T20
   Blast", "Vitality Blast", "Vitality Blast Men"), `teams` (the player's side) and the
   `from`/`to` match dates; `to` must be at least a week before the data was fetched, as Cricsheet
   adds matches a few days late. Verify fails on a name no match has. Use a threshold, never "top N": ties at a cut-off break a closed set.
   `sources` still lists a Wikipedia page about the competition.
3. `npm run content:cricsheet -- <id>` fills `answers` from the query: each answer gets its
   Cricsheet id and a name from its Wikipedia article (found through Wikidata), and `values` when
   the question has a metric. Re-running keeps answers already there (aliases and all) and drops
   any that no longer qualify. A player with no article found, or with several (two Cricinfo ids
   linked to different articles), is reported: add them by hand with
   their `cricsheet` id and `wiki`, or change the question.
4. Spellings, verify and rank as usual. Verify re-runs the query and fails unless the answers are
   exactly the players it finds, each with a Wikipedia article.

Limits:

- **Afghanistan.** Cricsheet leaves out every match involving Afghanistan (and the Afghanistan
  Premier League). For player questions we accept that: the answers are the figures in
  Cricsheet's data, without those matches. A country or team question must not mark a right
  answer wrong, so check whether Afghanistan, or a team that played it, qualifies. Add each
  one by hand with `missingFromCricsheet` (its figure and a source) and its `values`; the fill
  keeps it. Drop the question if you can't confirm the figure.
- **Coverage.** Men's Tests and ODIs are complete from 2007 (2004–06 miss whole series), T20Is
  and the big leagues throughout, except the first five Big Bash seasons (start from 2016–17).
  Women's internationals from about 2019 (the 2017 ODI World Cup and the 2018 T20 World Cup are
  complete; earlier World Cups and bilaterals are patchy), and women's associate T20Is are
  patchy throughout: check country questions against Wikipedia's records. Don't bound a query
  earlier. A query can't run past 7 days before the data snapshot, so a span still being
  played says where it stops ("to November 2026").
- **Missing competitions.** Cricsheet has no Global T20 Canada. A franchise question must check
  its season pages on Wikipedia (and the 2018 Afghanistan Premier League's) and add teams by hand
  with `missingFromCricsheet`. The County Championship is near complete only from 2021: 2014–19
  misses about 10 to 17 matches a season, so don't count hauls or hundreds across those years.
- **Wikipedia's lists can be stale.** "List of X Test cricketers" pages update rows at different
  times and leave new players blank. Check the totals against Cricsheet, which is a floor for
  anyone who debuted from 2007: a higher Cricsheet figure means the page is behind. Verify can't
  catch this, as it only checks that the page links the player.
- **Associates.** Open T20I lists fill up with associate players; limit `teams` for a fair
  question.

### Simplify

Players read the prompt against a 20-second clock, so a long prompt full of caveats confuses more
than it protects. After drafting, cut each prompt down to one idea:

- **One subject, one condition, one period.** "Name a bowler who took 40 or more County
  Championship wickets in 2025." Aim for 15 words or fewer; 20 is the limit.
- **No bracketed caveats or "except" clauses.** If an edge case needs a caveat, accept it as an
  answer instead (a generous closed set beats a fussy prompt), or narrow the question so the edge
  case can't arise.
- **No long "or" lists.** Name one competition, or the family ("a men's T20 franchise league");
  never list five. Put the detail in `category` or `sources`, not the prompt.
- **Change the question rather than patch it.** If it only works with three qualifiers, pick a
  simpler scope (one season, one format, one country) and let the answer list do the work.
- A bracketed period, "(1988–2026)", is fine.

`npm run content:prompts -- <ids|batch>` lists prompts that are long, bracketed, full of "or"s or
lists, or that carry "except"-style caveats. Every new question passes it; if one truly can't, say
why in the batch report.

### Spellings

Players type fast under a 15–25 second clock, so each answer needs the forms people really type.
The matcher handles some of this automatically:

- **Ignored:** case, accents, punctuation, spaces, a leading "the", and "&" vs "and".
- **Small typos:** one slip in 5–8 letters, two in 9 or more. Swapped letters count as one slip,
  and doubled or missing double letters are forgiven ("Flintof", "Traford").
  A short word (three letters or fewer) can take at most one slip, so "mid-on" never passes for
  "mid-off", nor "leg" for "off".
- **Decoys:** a typo is refused when the guess is at least as close to a real name of the same
  kind elsewhere in the bank (a different Wikipedia article) as to the answer, so "Yorkshire"
  never passes for "Berkshire". Players and `other` answers (coaches, umpires) count as one kind.
  The build works these out from day 17 on (earlier days had started). For a likely wrong name
  that isn't in the bank, list it in the question's `decoys` ("Mohammad Asif" next to "Mohammad
  Amir"). A decoy as close as the answer refuses a real typo too, so add that typo as a
  misspelling ("Mohammed Sami" for "Mohammad Sami", next to "Mohammed Shami").
- **Short forms:** generic words are dropped ("Lancashire" for "Lancashire County Cricket Club",
  "Wankhede" for "Wankhede Stadium").
- **Acronyms:** three or more letters ("MCG", "CSK"), or two for teams ("MI").
- **Surnames for players.**

A generated form is accepted only if no other answer in the question produces the same form.

Add the rest by hand, once for the whole bank, in `src/data/spellings.json`. It's keyed by the
answer's Wikipedia article (`verified.wiki`), so "Punter" counts in every question Ricky Ponting
answers, including ones written later:

```json
"Ricky Ponting": { "aliases": ["Punter", "Ricky Thomas Ponting"], "misspellings": ["Rikki Ponting"] }
```

The article's title counts as a name too, unless it has a bracketed part ("The Oval (Llandudno)"). If a question calls the answer something else
("Delhi Daredevils", article "Delhi Capitals"), that name must be in the entry's `aliases`.
Otherwise the entry isn't used, as the answer may only have been found on that article (a team
verified on its league's page).

A shared form is left out of a question where it could mean another answer or a decoy written on
the question ("AB" with
both Border and de Villiers, "Marsh" with both brothers). Don't share a name that means something
better known elsewhere ("Wanderers" for the Old Wanderers), or a place with several answers. A person's
surname is never shared: player questions accept it when it's safe, and `other` questions (coaches,
umpires) list it on the answer. Nor is a nickname for only the men's or women's side on an article
about the country ("Black Caps" goes under "New Zealand national cricket team").

Put `aliases` and `misspellings` on the answer in the question file only when they suit that
question alone: "Wales" for England, a place name given to one of two teams there, or an answer with
no article of its own. These always count, even where the shared file would leave them out. A
question that asks for a name itself ("a former name of…") sets `"ownSpellings": true`, which keeps
the shared ones out, so "Mumbai" isn't taken for "Bombay". The bank tests fail if a question repeats something the shared file already gives it, or if no answer uses
an entry (after Wikipedia renames an article, say).

- `aliases`: other correct names that should score the same as the full name:
  - **Nicknames** that fans use as a stand-in: players ("Freddie" Flintoff, "Punter", "Warney",
    "Jimmy" Anderson, "The Don"), teams ("Proteas", "Black Caps", "Windies", "Baggy Greens") and
    grounds ("the G" for the MCG, "the Home of Cricket" for Lord's).
  - Former, sponsor and non-sponsor names ("Narendra Modi Stadium" / "Motera").
  - Short names that aren't just the name minus generic words ("Sunrisers", "Murali", "Pindi").
  - **Place names for teams named after a place** ("Dhaka", "Cape Town", "Texas"), so a fan can
    get there from geography. Where several teams share a place, the place name goes on the
    best-known one (the most common tier), so it scores that team.

  A nickname only goes in if it clearly means that one answer within this question; if two answers
  share it (two players called "Smudge"), leave it out. The bank tests reject collisions.
- `misspellings`: common wrong spellings that typo tolerance won't catch, e.g. "Muralidaran",
  "Saklain Mustak", "Brian Lara" spelt "Bryan Lara".
- `decoys` (on the question): likely wrong real names that aren't in the bank, for the matcher
  to refuse rather than take as a typo (see Matching).

Run `npm run content:spellings -- <id>` to see every accepted form per answer. Answers marked
"name only" need a look. An answer whose article
has a shared entry under another name is pointed out. Aliases and misspellings may not collide with
another answer; the bank tests check this.

## 2. Verify (Wikipedia)

`npm run content:verify` checks each answer and records the result on it (Cricsheet questions are
checked against their query instead: see [Cricsheet questions](#cricsheet-questions-stats)):

1. **The answer is on Wikipedia.** The tool looks up `wiki` if set, otherwise the answer's name,
   then `<name> (cricketer)` for players. Redirects are followed. A concept with no article of
   its own (a fielding position, a type of delivery) passes if it's named on a source page. A
   disambiguation page, or no article and no mention, is a failure: set `wiki` to the right title
   (the tool suggests some) or fix the answer.
2. **The answer appears in a source page.** The answer's article must be linked from one of the
   question's `sources`, or its name or an alias must appear in the source text.
3. **The result is stored** on the answer as `"verified": { "wiki": "<article>", "date": "YYYY-MM-DD" }`.

Wikipedia responses are cached in `.cache/wikipedia` for a week, so a re-run after fixing one
answer only fetches what changed; pass `--fresh` to ignore the cache, and use it on the last verify run of a batch so
the stored results reflect Wikipedia today. Both Wikipedia services
allow only small bursts, so requests go one at a time, 0.6 s apart.

The tool prints every failure. Fix the data, which usually means the wrong article, a missing
alias, or an answer that isn't really correct, then run it again. **Never** mark an answer
verified by hand: if the tool can't confirm it from Wikipedia, the answer doesn't ship.

Completeness is checked by a person. The tool also lists articles linked from the source pages that
aren't answers. Most are noise, but go through the list for anything that should be an answer.

## 3. Rank (rarity)

Tiers aren't chosen by hand; they're computed from two signals and stored in the data.

**General obscurity: how well known the answer is in its own right.** Measured by the answer
article's Wikipedia page views over the last 12 months (`views`, fetched by `content:rank`).
Fewer views means rarer. A little-known country, player or ground scores high here whatever the
question.

The views API allows only about 10 lookups a minute, so `content:rank` reuses the figure any
question in the bank already has for an article and looks up only new ones. Pass `--fresh` to
fetch them all again.

If a later verify finds an answer a better article, its views are still the old article's, and
`viewsFrom` records that. Re-rank the question if its day hasn't started. A started day keeps its
tiers, so it keeps the old views and `viewsFrom`.

**Question-specific obscurity: how marginally the answer fits this question.** Set by the
question's `metrics`, with a value per answer in `values`. Examples:

| Question                                 | Metric                        | Rarer when                |
| ---------------------------------------- | ----------------------------- | ------------------------- |
| Teams to have beaten Australia in a Test | Number of wins                | lower                     |
|                                          | Year of their most recent win | lower (longer ago)        |
| England men with 50+ Test caps           | Caps                          | lower (only just made it) |
| England Test captains                    | Tests as captain              | lower                     |
| Grounds to host a Test                   | Tests hosted                  | lower                     |

**Guessability: whether the answer is a safe guess across the bank.** Some answers are rare in
almost every question they fit, like Derbyshire, the least-viewed first-class county, so players
learn to guess them for big runs. `guess` is the share of an answer's other questions with the same
answer type where it ranks Six or better (counted before guesses, so none feeds another). It's 0
until a name is in at least three other questions. Player questions are left out: with thousands
of players, being rare across overlapping squad and records questions doesn't make one a safe
guess. `content:rank` stores it on each answer.

**Score.** Each of the first two signals becomes a percentile within the question (0 = most
common, 1 = rarest), averaged across metrics. They are combined as

```
rarity = (1 − w) × general + w × specific − 0.5 × guess
```

`w` is the question's `specificWeight`: 0.5 by default when the question has metrics, and 0 when it
doesn't. Raise it when the question-specific angle is what makes an answer impressive.

**Re-tier after adding questions.** New questions change other answers' guesses. Run
`npm run content:retier` to recompute guesses and tiers for every question not on a started day,
from stored views with no lookups. `content:rank` and `content:retier` skip questions on started
days, including ones scheduled again later: their tiers are locked.

**Tiers** come from ranking by score, rarest first: the top answer is **Out of the ground**, then
about 18% **Six**, 25% **Four**, 27% **Two**, and the rest **Single** (at least 2 in each tier).

**Overrides.** If a computed tier is clearly wrong, for example a very famous answer whose article
happens to get few views, set `"override": { "tier": "single", "reason": "…" }`. The reason is
required and is reviewed like code. Keep overrides rare.

When at least a third of the answers share one article (fielding positions all live on "Fielding
(cricket)"), page views can't separate them. `content:rank` then sets `"popularity": "mentions"`
and measures how well known each answer is by how often the source pages mention it (`mentions`).
Metrics and overrides still apply on top.

## 4. Schedule (variety)

`src/data/schedule.json` holds the launch date and each day's 6 question ids (one over) in ball order.
`npm run content:schedule` appends new days, and `npm test` checks the whole schedule.

Variety matters most within a day, then within a week. After a week, similar questions are fine
(new angles get harder to find), and after a month a question can be used again.

**Within a day** (strongest):

- **Different categories:** no two questions share a `category`.
- **Different countries:** no two questions share a country tag, so a day never has, say, India's
  players and India's teams. England is the exception, with up to two a day: the quiz leans
  towards English cricket (counties, clubs, grounds). A question tagged with several countries
  counts towards each. Days 1–4 were played before this rule and keep their clashes.
- **One women's cricket question:** at most one question tagged `women` without `men`. Questions
  open to men's and women's answers don't count. Days 1–3 were played before this rule.
- **Different answer types:** at most one question per `answerType`, except players (up to three).
- **Not too much general knowledge:** at most 2 questions tagged `general` (laws, kit, shots,
  positions).
- **Mixed formats:** at most 3 questions share a format tag (`test`, `odi`, `t20`).
- **Beyond men's internationals:** at least one question about women's, domestic, franchise or
  general cricket.
- **Balanced difficulty:** a question's difficulty is how little-known its well-known answers are.
  Days are dealt hardest-first onto the day with the lowest difficulty so far, and each day runs
  from easiest to hardest, so ball one is the most approachable.

**Within a week:** in any 7 days in a row, a category appears on at most 2 days.

**Re-use:** a question can be scheduled again once 30 days have passed since it last played.

`npm run content:schedule -- --days=N` adds N days; add `--ranked-only` to use only questions that
have finished verify and rank (handy while ranking is still running).

### Locked days

Once a day has been pushed to GitHub and has started anywhere in the world (it starts at UTC+14,
so today counts, and so can tomorrow), its questions can't change: someone may already be playing
it, and finished days are someone's scorecard.

- **Locked:** the questions, their order, the prompts, categories, answer types, answers,
  tiers and deliveries. Deliveries aren't in the lock fingerprint (adding them would have broken
  the live site's locks), so a changed delivery on a started day isn't caught automatically.
- **Still allowed:** new aliases and misspellings (more ways to get a right answer), and format
  changes such as file layout or ids. Don't remove an alias or misspelling from a started day:
  that turns a right answer wrong. `content:check-pushed` (CI) reads every started day from the live
  site and fails if a name, spelling, surname or short form it accepts would stop counting or
  score another answer. If a new decoy causes it, add the form to that question's answer. This covers
  `src/data/spellings.json` too, which changes every day its answers are on.
- **Decoys aren't locked:** a new name or alias in the bank can add a decoy to a started day (day 17 on),
  which can refuse a typo that counted before. If a new question's answers sit close to a started
  day's answers, check `public/days/<n>.json` after `npm run days` and add misspellings for
  typos the new decoys would refuse.
- `src/data/locked-days.json` holds a fingerprint of each scheduled day. `content:schedule` locks
  new days automatically; after editing a future day, run `npm run content:lock`, which refuses
  if a started day would change. Never edit the lock file by hand.
- If the owner decides a started day must change anyway, record it in
  `src/data/relocked-days.json`: the day, its locked fingerprint (`from`), the new one (`to`) and
  why. The lock and the CI check then accept exactly that change, and nothing else on that day.
  Day 4 is the only one so far.
- Started days can't be removed or reordered, and the launch date can't move. To redo days that
  haven't started, edit them in place in `schedule.json` and run `npm run content:lock`; don't cut
  the schedule short and re-run `content:schedule`, which would record permanent `segments`.
- **Days can be added at any time, even after the schedule has looped back to day 1.**
  `content:schedule` adds them with `appendDays`: if the loop has started, it records a segment
  in `schedule.json` so the next over plays the first new day, and every over that has started
  keeps the day it played. Don't edit `segments` by hand.
- A day counts as started an hour before UTC+14 reaches it, to cover the time a deploy takes.
- The build publishes the locks with the site, and CI checks every push and pull request
  against the live site's locks (`npm run content:check-pushed`). So a failed push, a
  force-push or an edited lock file can't sneak a change to a started day through. The deploy
  job checks again, in case it's re-run later on its own.
- Changing what `fingerprint()` in `src/engine/locks.ts` covers changes every day's hash, so
  every push would fail against the live locks. Don't, once launched, unless the check is taught
  to read both versions.

The build turns each scheduled day into its own file (`days/N.json`) that the page fetches, so
changes to questions or the schedule reach players on the next build and deploy.

## Free Hit (Sundays)

The bank is `src/data/free-hit.json`, in Sunday order: the first is for 20 December 2026, the next
for a week later, and so on. It doesn't loop, so add more before it runs out. The 52 there last until
12 December 2027.

- **Ask for a figure nobody just knows** but a fan can estimate: at least 40, better in the hundreds
  or thousands. Avoid famous numbers.
- **The figure must not move.** Use retired players, as a started Sunday's answer can't change.
- `source` says where the answer is: the Wikipedia `article`, the `format` (the article its infobox
  column links to, such as "First-class cricket") and the `stat`.
- Leave `answer` at 0 and run `npm run content:free-hit`, which fills it in from Wikipedia and sets
  `verified`. Finish with `-- --fresh`. Never type an answer in by hand.
- **Started Sundays are locked**: prompt, unit, answer and place in the list.
  `npm run content:check-pushed` compares them with the live site. Add new ones at the end.
- They aren't part of the question pool, so the dashboard doesn't need a refresh.

## Dashboard

The [question bank dashboard](https://claude.ai/artifact/YWNssFBbrT6WhhmPkVz4R6) (a private
claude.ai artifact) shows where the bank stands: each day's difficulty, the spread of difficulty
and topics, maps of the countries in the questions and answers, and every question's status.
It reads three files exported from `src/data`, so it only changes when they're re-exported.

**Refresh it in the same session as every change to the question set**: new or edited questions,
re-ranks, new deliveries or newly scheduled days. Claude does this with its Artifact tools:

1. `npm run content:dashboard` writes `questions.json`, `slots.json` and `countries.json` to
   `content-reports/dashboard/` (not committed).
2. Upload each file to the artifact as an asset.
3. Point the `questions`, `slots` and `countries` datasets at the new uploads (`source.url`) and
   set `updated.at` to now. Leave the `world` dataset (the map outlines) alone.
4. Delete the old uploads once no dataset names them.

The questions map counts a question for every country it's about: its country tags, any country
its prompt names (not one it rules out, as in "other than England"), and the country of any
domestic competition or side it names (`PROMPT_PLACES` in `tools/dashboard.ts`; add new ones
there). Unlike tags, this has no four-country limit.

Answers are placed on the answers map by the answer itself for national sides, otherwise by the
question's country tag when it has exactly one. A new country answer that the map doesn't colour
needs its world-atlas name added to `MAP_NAMES` in `tools/dashboard.ts`.

## Tags

Use these so the scheduler can mix days: `men`, `women`, `test`, `odi`, `t20`, `franchise`,
`domestic`, `international`, `general` (laws, equipment, positions, shots), plus a country tag for
each country the question is about when it's about one to three countries (`england`, `india`,
`australia`, `bangladesh`, …; the list is `COUNTRY_TAGS` in `src/engine/types.ts`). A question
spanning four or more countries, such as the winners of eight T20 leagues, isn't about any one of
them, so it gets no country tags.
