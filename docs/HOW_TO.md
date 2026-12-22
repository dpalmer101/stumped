# Stumped: how to…

Step-by-step recipes for common jobs. The detail and the reasons behind each rule are in
[CONTENT.md](CONTENT.md) (questions), [REQUIREMENTS.md](REQUIREMENTS.md) (rules) and
[CRITERIA.md](CRITERIA.md) (what every change is checked against).

Two rules apply to all of them:

- **Started days never change.** A day that has been pushed and has started anywhere (today, past
  days, and possibly tomorrow) keeps its questions, answers, tiers and deliveries. Only new aliases
  and misspellings are allowed. See [CONTENT.md, Locked days](CONTENT.md#locked-days).
- **Run the checks before pushing:** `npm run build`, `npm run lint`, `npm test`,
  `npm run test:e2e`, and after any question change `npm run content:check-pushed`, which CI runs
  against the live site's locks.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:5173/stumped/. Useful URL parameters (local only unless noted):

- `?night`: floodlights, whatever the time.
- `?reset`: clears saved progress.
- `?freehit`: a Free Hit on any day, once the over is finished; reload for another go. `?freehit=12`
  picks the twelfth question.
- `?theme=christmas` (or another season day, or `none`): a seasonal home screen on any day. Works
  on the live site too.
- `?freeze`: the winter freeze outside winter (a screen left a minute frosts over). Works on the
  live site too.

## Add Free Hit questions

1. Add entries at the end of `src/data/free-hit.json`, with `answer` 0 and a `source`
   ([CONTENT.md, Free Hit](CONTENT.md#free-hit-sundays)).
2. Run `npm run content:free-hit -- --fresh` to fill in the answers from Wikipedia.
3. Run `npm run days` and `npm test`.

## Add more questions

1. **Pick a theme.** Keep each batch about two-thirds international, with only a few questions from
   any one league ([CONTENT.md, Write](CONTENT.md#1-write)). `npm run content:gaps` shows which answer types the pool is short of, and
   [THEMES.md](THEMES.md) has checked ideas with their source pages.
2. **Draft it** from a Wikipedia list page:

   ```bash
   npm run content:draft -- <id> <wikipedia url…> [--type=ground] [--tables=1,3] [--column=Venue] [--value=Tests]
   ```

   Trim `content-drafts/<id>.json`, then write the prompt, `category`, `tags`, `sources`, the
   difficulty `rating` and any `metrics`. Move it into a file in `src/data/questions/`.
   Follow the rules in [CONTENT.md, Write](CONTENT.md#1-write): a closed set of 20–60 answers
   (16 will do for county questions, 14 for a squad with `"squad": true`, and easy ones can go to about 110, a country's career milestones higher), bounded in time, all on
   Wikipedia.
   For a stats question (players reaching a figure in a competition or year), use Cricsheet
   instead: write a `cricsheet` query and run `npm run content:cricsheet -- <id>`
   ([CONTENT.md, Cricsheet questions](CONTENT.md#cricsheet-questions-stats)).
3. **Simplify** each prompt to one idea, under 20 words, with no bracketed caveats or long "or"
   lists: `npm run content:prompts -- <id>` must list nothing
   ([CONTENT.md, Simplify](CONTENT.md#simplify)).
4. **Spellings.** Add aliases, nicknames and common misspellings to `src/data/spellings.json`
   (shared by every question; see [CONTENT.md](CONTENT.md)), then check every accepted form:
   `npm run content:spellings -- <id>`.
5. **Verify** every answer against Wikipedia: `npm run content:verify -- <id>`. Fix failures and
   re-run; finish with `--fresh`. Never mark an answer verified by hand.
6. **Rank** to set the tiers: `npm run content:rank -- <id>`, then `npm run content:retier`,
   as new questions change other answers' guessability. Review with
   `npm run content:report -- <id>`.
7. **Delivery:** `npm run content:deliveries` gives it one from its difficulty band.
8. **Schedule** new days if needed: `npm run content:schedule -- --days=N`. This also locks them.
9. **Check:** `npm test` runs the bank rules. Delete the theme's row from THEMES.md.
10. **Refresh the dashboard** ([CONTENT.md, Dashboard](CONTENT.md#dashboard)).

## Re-balance questions

What you can change depends on whether the day has started. Everything below applies to
questions and days that haven't.

**See where things stand first:**

```bash
npm run content:difficulty   # every question's 1–10 difficulty, and each day's average
npm run content:report       # each question's answers, rarity scores and tiers
npm run content:gaps         # easy / medium / hard counts, and short answer types
```

**A tier looks wrong** (a famous answer scored as a six, say):

- If the question-specific angle should count for more, raise the question's `specificWeight`
  (0–1; default 0.5 with metrics) and re-run `npm run content:rank -- <id>`.
- For a single answer, add `"override": { "tier": "single", "reason": "…" }` and re-run
  `npm run content:rank -- <id>`: tiers are only stored when ranking runs, so `npm test` fails
  until it does. Keep overrides rare; the reason is required.

**One answer is a go-to guess** (out of the ground in question after question): guessability
handles this for non-player answers. Run `npm run content:retier` after adding questions, and check
the answer's `guess` in `npm run content:report -- <id>`
([CONTENT.md, Rank](CONTENT.md#3-rank-rarity)).

**A question is too hard or too easy:** fix its `rating` (recency, breadth, conditions; see
[CONTENT.md, Difficulty rating](CONTENT.md#difficulty-rating)) or its answer set, then run
`npm run content:deliveries`. That swaps the delivery when the question has moved band. `npm test`
fails if any unstarted question's delivery is in the wrong band.

**A day is lopsided** (too hard, two similar questions, a clash):

1. Edit that day's ids in `src/data/schedule.json`. Swap questions between unstarted days, or
   bring in unused ones. Each day runs easiest to hardest.
2. `npm run content:lock` re-locks the edited days. It refuses if a started day would change.
3. `npm test` checks the variety rules ([CONTENT.md, Schedule](CONTENT.md#4-schedule-variety)).

Don't cut the schedule short and re-run `content:schedule` to redo days; edit them in place.

**Afterwards**, refresh the dashboard.

## Add a seasonal theme

Seasonal themes dress up the home screen on certain dates, on top of whichever format is chosen.
Christmas also puts Santa hats on the players (`santaHat` in [src/ui/pixels.ts](../src/ui/pixels.ts),
switched on by `hats` in app.ts).
They never change questions or scoring. Christmas (24–26 December, UK players only) and New Year
(31 December–1 January) are the examples to copy.

1. **Dates and banner**: [src/engine/season.ts](../src/engine/season.ts).
   - Add the new days to `SeasonDay` and `SEASON_DAYS`. These names are also the `?theme=` values.
   - Add the season to `Season` and map its days in `seasonOf`.
   - Add the date check to `seasonDayOn`. Pass the `uk` flag through if it's UK only.
   - Add each day's banner line to `seasonBanner`. Keep it short enough for one line on a phone.
2. **Quote and artwork**: [src/ui/season.ts](../src/ui/season.ts).
   - Add the quote to `SEASON_QUOTES`. Our own copy and made-up people only.
   - Write functions that return the decorations as inline SVG or HTML, like `garlandHtml` or
     `skyArt`. Mark them `aria-hidden="true"`, and use fixed positions rather than random ones.
   - Pick the banner icon in `bannerHtml`.
3. **Place the artwork**: in `homeHtml` in [src/ui/app.ts](../src/ui/app.ts), add a line like the
   Christmas and New Year ones that puts your decorations around `top` (the logo, date and banner).
4. **Style it**: [src/styles.css](../src/styles.css), "Seasonal home screens" block.
   - Scope everything to `.season-<name>` and give its banner a colour.
   - Check it in all four formats; two have dark backgrounds.
   - Add animations to the `prefers-reduced-motion` rule: pause them, or hide anything that would sit
     over text.
5. **Test it**:
   - Unit tests for the dates in [tests/unit/season.test.ts](../tests/unit/season.test.ts).
   - End-to-end tests in [tests/e2e/season.spec.ts](../tests/e2e/season.spec.ts).
   - Add one of its days to the seasons loop in
     [tests/e2e/accessibility.spec.ts](../tests/e2e/accessibility.spec.ts). The loop opens
     `?theme=<value>`, so it needs a day value (`easter-sunday`), not the season's name (`easter`).
     `christmas` and `newyear` only work because they are both.
   - Look at it with `?theme=<day>` in each format.
6. **Pictures**: add one of its days to `SCREENS` and the seasons loop in
   [tools/gallery.ts](../tools/gallery.ts), again as a day value. Then `npm run build` and
   `npm run gallery -- --stills`. Pictures are taken with reduced motion, so anything hidden for
   reduced motion (like the snow) won't be in them. Look at the new images before committing.
7. **Docs**: add it to the seasonal home screens list in REQUIREMENTS.md §9 and to the decisions
   log, and update the seasonal line in CRITERIA.md, in the same commit.

No What's new item is needed: seasonal looks are a visual change (REQUIREMENTS.md §10a).

## Change how the game looks

Any change to styles, scenes, layout or on-screen copy regenerates the pictures in the same commit,
after `npm run build`:

- `npm run gallery -- <formats> --stills` for [GALLERY.md](GALLERY.md). Name only the formats that
  changed (`hundred`, `village`, `test`, `oneday`). Leave off `--stills` only when an animation
  changed. Needs ffmpeg.
- `npm run screenshots` if the README picture would change.

Commit only the images that changed.

## Change a rule or add a feature

- Update REQUIREMENTS.md and CRITERIA.md in the same commit.
- If players could miss the change, add a short What's new item to
  [src/engine/news.ts](../src/engine/news.ts). Never reuse an id. Not for visual changes or new
  questions.
- Game logic goes in `src/engine/`: pure, with no DOM, and unit tested.
