# Stumped — product requirements

A free daily cricket knowledge game. One over a day: six balls, one question per ball. Name a correct
answer before the ball's time runs out (15–25 seconds, by delivery); the rarer the answer, the bigger the shot. Runs out the time and you're out.

## 1. Audience and platform

- Cricket fans of any level, with questions aimed slightly at UK-based fans who know English county and international cricket from the mid-1990s on. English-language UI.
- Static web app on GitHub Pages: no backend, no accounts. Only anonymous counts (GoatCounter):
  visits, overs started and overs finished. No cookies, no personal data, no answers or scores;
  nothing counted on local copies or when the browser asks not to be tracked.
- Mobile-first; works on current Chrome, Safari (iOS and macOS), Firefox, Edge.

## 2. The daily innings

- One puzzle per day, the same for everyone. The day rolls over at the player's **local midnight**.
- Puzzle number = days since launch date + 1 (shown as "Stumped #12").
- A puzzle is **one over: 6 balls**, played in order. Each ball is one question.
- A player can play each puzzle **once** on its day. After ball 6, reopening or reloading the page
  shows that day's scorecard until the next puzzle unlocks at local midnight.
- **Archive:** from the home screen, the player can play any day so far, today included, and see
  their score for each. The first finished play of a day counts in their stats but never in a
  streak. Playing again is allowed but doesn't replace that score. Today's over, if not yet played,
  is played as normal (streak and all).
- Limitation: with no backend, clearing site data or using another browser/device allows a replay.
  We accept this; there are no leaderboards to protect.

## 3. A ball

1. The ball waits in a "Ready" state with the **question hidden**: a card like the result card
   with the umpire's call, **Play!**, and a **Face ball one** (etc.) button naming the delivery
   coming and its time (§3a). When the player taps it
   the question appears, the bowler runs in and the timer starts at the same moment (the tap also
   lets the browser play sound). The question is never shown before its timer is running.
2. The ball's timer starts: 15, 20 or 25 seconds, by delivery (§3a). The player types answers into a single text box and presses Enter.
3. **Correct answer** → the ball ends. The batter plays a shot matching the answer's tier (§4).
4. **Wrong answer** → a "miss" (play and miss / beaten outside off). The guess is listed as a miss,
   the timer keeps running, the player tries again. Unlimited guesses.
5. **Repeat guess** (same normalised text as an earlier miss) → gently flagged, not counted again.
6. **Timer reaches 0** without a correct answer → **OUT**. The ball scores 0 and adds a wicket.
   Whatever is still typed in the answer box when it hits 0 is played as a last guess first, so
   the player needn't race to press **Swing** (the answer button): right, it scores; wrong, it
   counts as a miss and the ball is out.
7. After the ball: a result panel shows the shot, runs, the answer given and its tier (or the
   dismissal). No other answers are revealed until the innings is over. One tap on **Face ball Two** (etc.)
   bowls the next ball (its question appears only then); after ball 6 it's **See scorecard**.
   Every Face ball button says what's coming on a second line (§3a).

## 3a. Deliveries

Every question has a delivery, chosen from its 1–10 difficulty when the question is written and
stored with it, so every player faces the same ball. Every Face ball button carries a second
line with the delivery and its time ("Fast ball · 15 seconds"). Players are never told outright how hard a question
is: the delivery and its time are the only hints.

| Difficulty | Time | Deliveries                                                                                  |
| ---------- | ---- | ------------------------------------------------------------------------------------------- |
| 1–3        | 15 s | Fast ball                                                                                   |
| 4–5        | 20 s | Good length, Full toss, Outswinger, Inswinger, Off cutter, Leg cutter, Off-break, Leg-break |
| 6–7        | 20 s | Bouncer, Yorker, Reverse swing, Knuckle ball, Googly, Doosra, Flipper                       |
| 8–10       | 25 s | Slower ball                                                                                 |

- Only Fast ball and Slower ball change the time, so the name alone tells the player what to
  expect. The 4–5 and 6–7 deliveries are cosmetic: the 6–7 ones are rarer, trickier balls that
  signal a harder question.
- Each delivery has one name, in one band only.

## 3b. Free Hit (Sundays)

A bonus question on Sundays, from 20 December 2026. It isn't one of the six balls.

1. Once ball six is done, the scorecard offers the **Free Hit**. Playing it is optional.
2. It asks for a **number** nobody is likely to know ("How many first-class runs did Alastair Cook
   score?"). The player has **one guess** and **30 seconds**. As with a ball, the question is hidden
   until its timer is running, the timer keeps running if the player leaves or reloads, and
   whatever is typed when it hits 0 is played. Nothing typed is "Timed out!", for 0.
3. The score depends on how far the guess is from the answer, as a percentage of the answer, too
   high or too low alike. Limits are inclusive:

   | Within | Shot              | Runs |
   | ------ | ----------------- | ---- |
   | 5%     | Out of the ground | 12   |
   | 10%    | Six               | 6    |
   | 20%    | Four              | 4    |
   | 40%    | Two               | 2    |
   | 80%    | Single            | 1    |
   | Beyond | Caught, not out   | 0    |

   An exact guess ("Spot on!") and one that's one away ("One off!") get fireworks and their own share
   mark (🎯, 🤏), but the same 12 runs. Players aren't told beforehand.
   Nobody is out off a free hit: a catch or a time-out scores 0 and takes no wicket, and shares as 0️⃣.
4. **It never counts towards the innings total**, averages, best scores or streaks. The scorecard
   shows it on a card of its own, and the share text gives it a line of its own once played.
5. Each Sunday's can be played **once**, on the day or later by playing that over from the archive. One
   left part-way can be resumed from there. Replaying an over
   doesn't reopen it.
6. If its question can't be loaded, or the list has run out, that Sunday simply has none. The
   over never waits for it: a late one joins the scorecard when it arrives.

## 4. Answer tiers and runs

Every question has a curated list of accepted answers, each in exactly one tier.

| Tier              | Runs       | Meaning                                 | Per question |
| ----------------- | ---------- | --------------------------------------- | ------------ |
| Out of the ground | 12         | The rarest, most obscure correct answer | exactly 1    |
| Six               | 6          | Rare                                    | ≥ 2          |
| Four              | 4          | Uncommon                                | ≥ 2          |
| Two               | 2          | Fairly obvious                          | ≥ 2          |
| Single            | 1          | The obvious answers                     | ≥ 2          |
| Miss              | 0          | Wrong guess (does not end the ball)     | —            |
| Out               | 0 + wicket | No correct answer in the ball's time    | —            |

- ≥ 20 accepted answers per question in total (≥ 16 for county questions: England has only 18 first-class counties; ≥ 14 for one side's squad at one event).
- Tier is about how few people would think of it, not how good the player was.
- No go-to answers: an answer that isn't a player (a country, county, team, ground and so on) and
  ranks Six or better in most of its other questions is marked down, so guessing it every time doesn't pay
  ([CONTENT.md, Rank](CONTENT.md#3-rank-rarity)).
- The tier is never shown before the player answers.

## 5. Dismissals

When a player is out, show a dismissal from a fixed set, chosen deterministically from the
puzzle number and ball number (so two players out on the same ball see the same one):
Bowled, LBW, Caught behind, Caught at slip, Caught in the deep, Caught & bowled, Stumped,
Run out, Hit wicket.

- Special case: **no guesses at all** in 20s → **Timed out**.
- Each dismissal has its own short animation (stumps flying, finger raised, catch, etc.).

## 6. Innings total

- Shown as **runs/wickets**, e.g. `27/2`, plus balls faced (always 6, one over).
- The scorecard lists each ball: question, answer given (or dismissal), tier, runs, misses.
- Only after ball 6 is the full answer list for every question revealed, grouped by tier, one ball
  at a time: the ‹ › buttons page between balls, and so do swiping left or right (a finger on a
  phone, two fingers on a trackpad) and the left and right arrow keys. On the first and last ball,
  the button that would lead nowhere is hidden.

## 7. Answer matching

- Case-, accent- and punctuation-insensitive; ignores leading "the", treats `&` as `and`,
  collapses whitespace.
- Each answer has a display name and optional aliases (e.g. "MCG", "Melbourne Cricket Ground").
  Aliases and misspellings are shared: one added for a player, team or ground counts in every
  question they answer, unless it could mean another answer there or the question asks for a
  name itself (a former team name).
- **Players**: surname alone is accepted if it is unique among that question's answers and no
  decoy (below) shares it; otherwise the player needs a fuller name (e.g. "M Waugh" vs "S Waugh",
  or "Tom Curran" when Sam Curran is a decoy).
- **Typos**: a guess within edit distance 1 (names 5–8 chars) or 2 (9+ chars) of exactly one
  answer or alias is accepted. Ambiguous or short guesses must match exactly.
  From day 17, a typo guess is refused when it's at least as close to another real name (from
  the question bank, same kind of answer, different person or place; or listed on the question)
  as to the answer: "Mohammad Asif" isn't "Mohammad Amir", "Yorkshire" isn't "Berkshire".
- No autocomplete or suggestions (they would give answers away).

## 8. Timer and sound

- Timer: a subtle thin bar across the bottom of the pitch scene, right above the question, that drains during the ball and
  turns red in the last 10s. No seconds are shown; screen readers get announcements at 10s and 5s.
- The timer is driven by stored timestamps, not by the page running. It **keeps ticking if the player
  leaves**: switching tabs or apps, locking the phone, reloading or closing the page. On return the
  remaining time is whatever is left; if it ran out while they were away, that ball is out (with
  "Timed out" if they had made no guesses). If the page stayed open, an answer left typed in the box
  is played first (see §3 step 6); after a reload it's gone. Nothing typed while away counts, so
  this stops players pausing to look answers up.
- A pulse sound (Web Audio, generated, no audio files) ticks once per second, faster
  every 0.5s in the last 10s and every 0.25s in the last 5s, with rising pitch.
- Mute toggle, remembered between visits. The bar's visual pulse continues when muted.
- Shot sounds: bat crack on any hit, crowd swell on Four and above, big roar on Out of the ground,
  "howzat" sting on Out.

## 9. Animation

- Head-on pitch scene (looking down the wicket at the batter, who faces the screen and stands to
  the left of the far stumps, which sit in the middle of the wicket; no keeper): bowler runs in and delivers as the timer starts; ball is held "in flight"
  while the player thinks; then resolves on answer.
- Per outcome:
  - **Single** – defensive push into the off side, batters run one.
  - **Two** – clip off the pads into the gap, batters run two.
  - **Four** – drive along the ground to the rope.
  - **Six** – lofted shot, lands over the rope in the crowd.
  - **Out of the ground** – huge hit, ball leaves the stadium, crowd flash.
  - **Miss** – ball beats the bat and carries on past the stumps; play continues.
  - **Out** – dismissal-specific animation.
- **Landing scenes** for Four, Six and Out of the ground: as the ball leaves the pitch, a pixel wipe in
  the theme's colours cuts to where it lands, a scene of its own for each theme (12 in all, see
  `src/ui/landing.ts`). Four: the ball reaches the rope. Six: it lands in the crowd. Out of the
  ground: it lands outside the ground. Each has a light, comic payoff in the theme's world. The
  result panel shows as soon as the landing does, about 1.2 s after the answer, and the landing plays
  on behind it; it never holds up the next ball.
- **Floodlights at night:** from 9pm to 5am (player's local time) the sky is dark and floodlights
  shine over the ground in every theme. The first ball's scene opens almost black, and the
  floodlights flicker on 1 second later, before the ball is faced; every ball after starts lit.
  Landing scenes match: their skies and clouds are darkened the same way.
- **Seasonal looks** (player's local date), on top of whichever format is chosen; looks only,
  never questions or scoring:
  - Christmas Eve to Boxing Day (24–26 December), UK players only (a browser language with region
    GB, such as en-GB, or the Europe/London time zone): falling pixel snow, a garland of cricket-ball baubles, a holly
    banner, snow on the walk-out button and a festive quote. During play the batter, bowler and
    fielder wear Santa hats, in the Free Hit too.
  - New Year's Eve and New Year's Day: the logo on a night sky with pixel fireworks over a ground and
    its floodlights, a gold banner naming the year ending or starting, and a New Year quote.
  - `?theme=christmas-eve|christmas|boxing-day|newyear-eve|newyear` shows one on any day, `?theme=none` hides
    it, for testing.
- **Half a minute on the home screen:** after a full 30 seconds on it (tab in front, no sheet
  open), a short pixel scene of 2–4 seconds crosses the screen, then another every 30 seconds:
  pigeons drop in, the groundsman's roller, a ball comes back, a Mexican wave, a dog on the pitch. Every
  format gets all five in its own colours. They come round in a shuffled order, each once before any
  repeats, and never the same one twice running. Leaving home or putting the tab in the background
  starts the 30 seconds again. Looks only; never in the way of a tap.
- **Winter freeze:** from 1 December to the end of February (player's local date), any screen
  left untouched for a full minute frosts over: feathery frost creeps in from the edges over a few
  seconds and blurs the page behind it, which can't be used until the ice is broken. Never during a
  live ball. A tap anywhere on the ice cracks it from that point and it shatters into shards that
  fall away; Enter, Space or Escape do the same. The page unlocks once the shards are gone. Any tap,
  key, scroll or swipe starts the minute again, and so does coming back to the tab. No hint is shown.
  `?freeze` freezes outside winter, for testing.
- `prefers-reduced-motion`: replace motion with a short fade + text result. Landing scenes show
  their last frame with no wipe; at night the floodlights are simply on. Seasonal snow is hidden and fireworks
  hold still. Nothing crosses the home screen, and nothing freezes.

- **The Free Hit:** after the swing the scene cuts to a side-on ground and follows the ball over
  zones marked with each band. An "Off by" meter counts down and the answer's digits settle as it
  flies; it comes down in the zone it scored. A tap, Enter, Space or Escape brings it straight
  down. With reduced motion the ball is simply shown where it landed.

## 10. Persistence and stats (localStorage)

- Today's progress (including a ball in progress and its start time) is saved the moment the ball is
  faced, and after every guess, so it survives a reload or closed tab. See §8 for what happens to
  the timer while away.
- Stats: innings played, average, highest score, current and best streak (days played in a row,
  on the day), count of each tier hit, ducks (0 runs total). Archive plays count in all but the
  streaks.
- The home screen shows played, average, best and streak on a **View your stats** button; the
  scorecard shows the stat tiles and every ball faced, then a **More stats** button. Both open the
  stats page (§10b).
- While a ball is live, the play screen fits the visible area, so an on-screen keyboard shrinks the
  pitch instead of pushing the timer and question off screen. It doesn't scroll, so dragging it
  with the keyboard up does nothing rather than jittering (from the answer box too; pinch zoom still works).

## 10a. What's new

- A returning player who opens the home screen with news they haven't seen gets a **What's new**
  sheet listing it, newest first, at most the latest 5. "Got it" (or Escape) marks every item seen,
  including any past the 5, so each item is shown at most once per browser.
- A new player gets How to play instead and never sees What's new: closing How to play for the
  first time marks every current item seen.
- Items live in `src/engine/news.ts`; each has an id that is stored once seen, so ids never change.
- **What to announce:** only changes that meaningfully change how the game is played, or a
  feature a player could miss in normal play but would benefit from (a new archive, say). Don't
  announce visual changes, new questions, new kinds of question, fixes or tweaks to wording. Keep
  it rare: a sheet every week trains players to dismiss it unread.
- **How to write one:** really short: a title of a word or two and at most three short sentences.
  Playful and creative, in the game's cricket voice (a pun or a wink is welcome), but the player
  must still come away knowing exactly what changed. For example: "Every ball now has a delivery.
  A fast ball gives you 15 seconds, a slower ball 25. Anything else? Same 20 seconds."

## 10b. Stats page

- Worked out only from what the device already saves (§10): each finished innings' ball outcomes.
  A day's questions never change once it has started, so ball _n_ of a day is matched to that day's
  question _n_ to find what it was about. The game fetches a cut-down list of every scheduled
  question's answer type, delivery and tags (`days/facts.json`) when the page opens. Overs 1–2
  were played on the day before deliveries, so their balls count as Regular unless replayed from
  the archive later.
- Shows, from top to bottom: the stat tiles; a **sweet spot** and **nemesis** (the best and worst
  pairing of a format with a country or a non-player answer type, e.g. "T20 Pakistan", "Test
  grounds"); **form** (the latest 14 innings, with the average of the last 7); every ball faced,
  with share of balls hit, share of hits a Six or better, and runs a ball; **strengths** by format,
  level, men's or women's, answer type, country and delivery speed (Fast, Regular or Slow: the
  20-second deliveries' names are only flavour, and balls from before deliveries count as
  Regular); runs and wickets by ball of the over; average score by weekday, and on the day against
  from the archive (each only once played); personal bests; and Free Hit (average and closest %
  off, shown as the game shows it, and bullseyes).
- A strength counts only after 8 balls of its kind: rows with fewer aren't shown, nor a group with
  none scored. Runs a ball is the measure, with share hit and balls faced beside it.
- If the questions can't be loaded, the strengths and sweet spot are left out with a note; the rest
  still shows. Back returns to whichever screen opened it.
- **Export data**, beside Back, gives a CSV with a row per ball (date, over, on the day or archive,
  outcome, runs, and the question's answer type, delivery, speed, format, level, men's or women's
  and country) and a row per Free Hit (guess, answer, % off). It opens the share sheet where the
  browser can share files, and downloads the file where it can't. Typed answers aren't saved, so
  aren't in it.

## 11. Sharing

- **Share** opens the device's share sheet wherever the browser offers one (phones and most desktops,
  on https pages), and otherwise copies the spoiler-free summary to the clipboard:

  ```
  Stumped #12 🏏 27/2
  🏟️ 4️⃣ ☝️ 1️⃣ 6️⃣ ☝️
  Out of the ground! · 🔥 3-day streak
  https://<user>.github.io/stumped
  ```

  Emoji per ball: 🏟️ out of the ground, 6️⃣ 4️⃣ 2️⃣ 1️⃣ runs, ☝️ out. The third line is a one-line
  verdict (e.g. "Duck 🦆", "2× out of the ground!", "Not out!") plus the streak from two days on.

## 12. Content (question bank)

- Answer types: countries, counties, teams, players, tournaments, positions, grounds, etc.
- Launch with **7 days × 6 questions** (42). Adding days must only mean adding data files.
- Prefer stable facts (e.g. "Test-playing nations", "English first-class counties").
  Time-sensitive lists ("players with 10,000 Test runs") must state an `asOf` date in the question.
- Each question records a `source` for fact-checking.
- If the schedule runs out, puzzles wrap around to day 1 (and log a console warning) rather than break.
- Answers live in the client bundle; light obfuscation (not security) to avoid casual spoilers in
  devtools is a nice-to-have, not v1.

## 13. Out of scope for v1

Accounts, leaderboards, multiple languages, adverts, and any analytics beyond
the anonymous counts in §1.

## 14. Decisions log

- 2026-11-24: Out of the ground = 12 runs.
- 2026-11-24: Being out never ends the innings; all balls are always faced.
- 2026-11-24: Possible answers are revealed only after the last ball, never between balls.
- 2026-11-24: Day rolls over at the player's local midnight.
- 2026-11-24: Wrong guesses cost only time; unlimited guesses.
- 2026-11-24: Head-on camera, no wicket keeper. Outcome calls use a modern heavy italic sans.
- 2026-11-24: Timer is a thin draining bar along the top, with no seconds shown.
- 2026-11-24: Each ball lasts 20 seconds (was 30).
- 2026-11-24: Player-facing copy never states how many answers a question has.
- 2026-11-24: Home screen description is exactly: "1 over, 6 questions" (originally "7 balls, 7 questions") / "Right answers get you runs" / "The rarer the answers, the bigger the shot".
- 2026-11-24: Everyone gets the same questions, in the same order, on the same date, so scores can be compared. The puzzle number in the share text says which day a score is from.
- 2026-11-24: Pitch scene and its animations are 8-bit pixel art: chunky pixels, flat colours, square ball, stepped (frame-by-frame) motion.
- 2026-11-24: Four player-selectable **format themes**, one shared layout: 100 (neon, night), Village (warm, rounded), Test (whites, classic serif), One Day (coloured clothing, blue/yellow). Chosen on the home screen or by tapping the format chip during play; remembered on the device. Each theme has its own venue backdrop, kit colours, ball (red for Test/Village, white for white-ball formats) and sightscreen. Theme never changes questions or scoring.
- 2026-11-24: The neon theme is labelled "100", not "The Hundred", to avoid trademark issues. No theme uses a real competition, team or brand name, logo or colour scheme.
- 2026-11-24: One play per puzzle per day; the timer keeps running while the player is away from the page; questions stay hidden until the ball is faced.
- 2026-11-24: No copyrighted or trademarked content: all images, sounds and names are generated or our own. Only question answers may use real (possibly copyrighted or sponsored) names. All dependencies must be open source and free to use with no commercial restrictions (see CRITERIA.md, Content and licensing).
- 2026-11-24: Nicknames (players, teams, grounds) count as correct stand-ins for the full name, via aliases, when they identify one answer in the question.
- 2026-11-24: A day is **one over: 6 balls, 6 questions** (was 7). Home screen first line reads "1 over, 6 questions".
- 2026-11-24: Each day's questions are a separate file fetched by the page, keeping the app small as the schedule grows. Not meant to hide future questions (casual game).
- 2026-11-24: From the UX review: a one-time "How to play" sheet (reopenable from home) explains that the first right answer ends the ball and shows the 1/2/4/6/12 ladder; the timer bar thickens and stripes in its last 5 s; the format chip is hidden while a ball is live; one tap goes from a result to the next ball; share text adds a verdict and streak.
- 2026-11-24: Balls are named, not numbered, in the game ("Ball Three of Six", "Face ball Four").
- 2026-11-24: Content variety: strongest within a day, then within a week; similar questions are fine after a week, and questions can be re-used after 30 days (see CONTENT.md).
- 2026-11-24: Anonymous play counts via GoatCounter, sent as a plain request (no third-party script, no cookies, no personal data), live site only, Do Not Track respected. Replaces "no tracking".
- 2026-11-24: Days are locked once pushed and started anywhere (UTC+14): no changes to their questions, prompts, answer types, answers or tiers. Aliases and misspellings can be added and the file format can change. Enforced by `locked-days.json`, the unit tests and a CI check against the locks published on the live site.
- 2026-11-24: The home screen shows one of 30 made-up pun quotes from made-up people, picked at random on each page load, under the format picker.
- 2026-11-24: A synthesised crowd reacts to each ball: claps for a single or two, a cheer that grows with a four, six or out of the ground, and a groan for a wicket. Mute silences sounds already playing.
- 2026-11-24: Questions lean towards UK fans of county and international cricket since the mid-1990s: nearly every question has a few answers they'd know, or answers guessable from geography. Teams named after a place accept the place name (on the best-known team where several share it).
- 2026-11-24: Typo tolerance can't swap a short word: "silly mid-on" no longer counts as "silly mid-off".
- 2026-11-24: The owner can replay today's over: holding the innings total for 3 s flips it to reveal a reset. Unadvertised; not offered for an earlier day.
- 2026-11-24: Three easter eggs, none affecting the score: a duck paces back and forth under a total of nought; five quick taps on the far stumps knock the bails off (any time except while a result plays out) ("Howzat!"); typing "Howzat" during a ball is an appeal (shows "Howzat!"), not a guess, though the clock keeps running; tapping the home logo bowls a ball into it and the letters fly off like bails.
- 2026-11-24: New days can be added after the schedule has looped back: the next over plays the first new day, and overs already started keep theirs (schedule segments).
- 2026-11-25: Archive mode: play any day so far; the first finished play of a day counts in stats but not streaks, and replays never replace it.
- 2026-11-25: The timer bar moves to the bottom of the pitch scene, and a live ball's screen fits above the on-screen keyboard.
- 2026-11-25: The far stumps stand in the middle of the wicket, with the batter to their left.
- 2026-11-25: An open page (home-screen app or browser tab) checks for a newer deploy when it comes back to the foreground and every 10 minutes, and reloads into it on the home screen, today's scorecard or the archive list: never during a ball, its result or an archive over.
- 2026-11-25: Fours, sixes and out of the ground cut to a themed **landing scene** showing where the ball lands (crowd, rope, outside the ground). It plays on behind the result, so input is never held up for more than about 1.2 s.
- 2026-11-25: A live ball's screen can't be dragged or scrolled (it already fits what's visible), so it no longer jitters under the iOS keyboard.
- 2026-11-25: When the timer runs out, an answer still in the box is played as a last guess. The answer button is labelled "Swing" (was "Play").
- 2026-11-25: From 9pm to 5am the scene is floodlit; the first ball's scene starts dark and the lights come on after 1 s.
- 2026-11-25: Ball one greets the player by local time: "Good morning" 5am–noon, "Good afternoon" noon–6pm, "Good evening" 6pm–midnight, none midnight–5am.
- 2026-11-26: All rights reserved, with no licence: the home screen footer and the README read "© 2026 Daniel Palmer. All rights reserved."
- 2026-11-26: No two questions on a day are about the same country (from day 5; days 1–4 had already been played). Days 5–10 were re-dealt to fit.
- 2026-11-26: Every question is rated for difficulty from 1 (easy) to 10 (hard), from recency, breadth, conditions (judged by the writer) and answer count, fame, guessability and niche (measured). Content reports only: not shown to players or used by the scheduler.
- 2026-11-26: Every question has a delivery picked from its difficulty band (§3a). Fast ball (1–3) gives 15 seconds, Slower ball (8–10) 25, every other delivery 20. Named before each ball. Assigned to every question, including days already played.
- 2026-11-26: Ball one's ready screen matches balls two to six: a result-style card reading "Play!" and a "Face ball one" button with the delivery and its time. The time-of-day greeting is gone.
- 2026-11-26: Women's-only questions score 1 harder than the men's equivalent, and women's player questions 2 harder (knowing the men's game helps with teams and grounds, not players).
- 2026-11-26: At most one women's cricket question a day (from day 5; day 4 had started). Questions open to men's and women's answers don't count. Days 6 and 7, and 14 and 15, swapped a question each to fit.
- 2026-11-26: At the owner's request, day 4 changed a few hours after it started at UTC+14, so the one-women's-question rule now applies from day 4: two of its three women's questions swapped with men's questions from days 8 and 10. Changes like this to a started day are recorded in `src/data/relocked-days.json`, which the lock and CI checks accept.
- 2026-11-26: A one-time What's new sheet tells returning players about changes to how the game is played (§10a), up to the latest 5; new players skip it. First item: deliveries.
- 2026-11-27: County questions need at least 16 answers instead of 20, as England has only 18 first-class counties (e.g. one-day cup winners since 1995).
- 2026-11-28: Easy questions, where nearly any sensible guess is right and the challenge is a rare answer, can have up to about 110 answers when a source keeps a complete list. One goes on each day that hasn't started, from day 7.
- 2026-11-30: Seasonal home screens for 24–26 December (UK only) and 31 December–1 January (§9), with a `?theme=` override for testing.
- 2026-12-04: After a minute on the home screen a short pixel scene crosses it, one of five in turn (§9); never with reduced motion.
- 2026-12-07: From day 17, typo tolerance won't turn another real name into an answer: a guess at least as close to a different name of the same kind elsewhere in the bank, or listed on the question ("Mohammad Asif" for "Mohammad Amir", "Women's T20 World Cup" in a men's question), is refused. The day files carry these decoys; days 1–16 had started, so they match as before.
- 2026-12-07: A surname alone no longer counts when a decoy shares it ("Curran" when Tom is the answer and Sam is a decoy). Days 17 on run to 31 December (day 38).
- 2026-12-07: England may have two questions a day (other countries still one), as the quiz leans towards English cricket. Days 17 on were re-dealt with the rule, running to day 29.
- 2026-12-08: The home screen scenes come after 30 seconds instead of a minute, and every 30 seconds after.
- 2026-12-08: In winter (December to February) a screen left alone for a minute freezes over until the player taps to smash the ice (§9). No What's new item: it finds the player.
- 2026-12-14: On the answers screen, swiping left or right (touch or trackpad) and the arrow keys move between balls, as the ‹ › buttons do; on the first and last ball the button that leads nowhere is hidden, not greyed out (§6).
- 2026-12-14: Stats questions (players reaching a figure in a competition or period) can take their answers from Cricsheet ball-by-ball data, checked by re-running the question's query; answers still need a Wikipedia article. Cricsheet must be credited in the game before such a question is scheduled.
- 2026-12-14: New question batches lean international: about two-thirds international, the rest domestic and franchise with only a few from any one league.
- 2026-12-15: A day may have up to three player questions (was two): most new questions are about players, and there aren't enough of other answer types to pair with them.
- 2026-12-15: Squad questions (one side's squad for one event) need at least 14 answers instead of 20, as a squad is 14 to 19 players.
- 2026-12-14: Question prompts are kept simple: one idea, at most 20 words, no caveats in brackets or long "or" lists. Edge cases are accepted as answers or designed out, not spelled out in the prompt.
- 2026-12-14: How to play includes "Questions are checked against Wikipedia and Cricsheet", both linked, which credits Cricsheet as its data licence requires.
- 2026-12-14: Country and team questions from Cricsheet include Afghanistan, or a team that only qualifies through a match against it, where it really qualifies. Cricsheet has no Afghanistan matches, so those answers are added by hand with their figure and a source.
- 2026-12-15: The **Free Hit** (§3b): a bonus number question on Sundays, scored by closeness (5/10/20/40/80% for 12/6/4/2/1) and kept out of the innings total. Its flight can last about 5 s, longer than other animations, so a tap, Enter, Space or Escape skips it.
- 2026-12-15: The Free Hit bank starts with 52 questions, a year of Sundays, all career figures of retired players, read from their Wikipedia infoboxes.
- 2026-12-15: Questions on career milestones for a country ("10 Test matches for England") can have as many answers as there are players who qualify, over 300 for some. They cover men and women unless the prompt says otherwise.
- 2026-12-18: Export data on the stats page (§10b) shares or downloads a CSV of every ball and Free Hit.
- 2026-12-18: A stats page (§10b) with strengths by format, country, answer type, delivery speed and more, form, bests and Free Hit, opened from a View your stats button on home and More stats on the scorecard.
- 2026-12-18: Rarity is lowered for non-player answers that rank Six or better in most of their other questions of the same answer type (Derbyshire was out of the ground in 14 of its 20 county questions). Started days keep their tiers.
- 2026-12-22: With the Christmas look, the players wear Santa hats during play (§9).
