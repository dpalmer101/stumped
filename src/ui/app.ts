import { claimEvent, countEvent, countVisit, eventKey, type PlayEvent } from "../analytics";
import {
  forcedFreeHit,
  loadDay,
  loadFacts,
  loadFreeHit,
  loadFreeHitNumber,
  schedule,
} from "../data";
import { type Ball, ballMs, guess, MAX_GUESS, startBall, tick, timeLeft } from "../engine/ball";
import { deliveryHint, deliveryMs } from "../engine/delivery";
import { TIMED_OUT } from "../engine/dismissal";
import { historyCsv, isoDate } from "../engine/export";
import {
  type Bullseye,
  bullseye,
  FREE_HIT_MS,
  type FreeHitPlay,
  type FreeHitQuestion,
  formatNumber,
  freeHitBand,
  freeHitDone,
  freeHitNumber,
  freeHitTimeLeft,
  mergeFreeHits,
  parseGuess,
  playFreeHit,
  tickFreeHit,
} from "../engine/free-hit";
import {
  canRevealAnswers,
  currentBallIndex,
  type Innings,
  isComplete,
  loadToday,
  replaceBall,
  total,
} from "../engine/innings";
import {
  computeInsights,
  type FreeHitGo,
  freeHitInsights,
  type QuestionFacts,
} from "../engine/insights";
import { createMatcher, type Matcher, normalise } from "../engine/match";
import { type NewsItem, newsIds, unseenNews } from "../engine/news";
import { isNight } from "../engine/night";
import { puzzleDate, puzzleNumber, questionIdsFor, scheduleHasWrapped } from "../engine/puzzle";
import { isUk, parseSeasonOverride, type SeasonDay, seasonDay, seasonOf } from "../engine/season";
import { shareText } from "../engine/share";
import {
  type BallMark,
  computeStats,
  formatCountdown,
  msUntilNextPuzzle,
  recordArchiveInnings,
  recordInnings,
  type Stats,
} from "../engine/stats";
import { swipeStep, WheelSwipe } from "../engine/swipe";
import {
  BALL_MS,
  BALLS_PER_INNINGS,
  type PlayableQuestion,
  RUNS,
  TIER_LABEL,
  TIERS,
  type Tier,
} from "../engine/types";
import { browserStore, load, readRaw, type Saved, STORAGE_KEY, save, THEME_KEYS } from "../storage";
import { Sound } from "./audio";
import { Flight } from "./flight";
import {
  FREE_HIT_HINT,
  freeHitCall,
  freeHitCard,
  freeHitQuestion,
  freeHitReady,
  freeHitResult,
  freeHitReveal,
  freeHitSpoken,
  spin,
} from "./free-hit";
import { WinterFreeze } from "./freeze";
import { HomeIdle } from "./idle";
import { bowledBall } from "./pixels";
import { pickQuote } from "./quotes";
import { duckSvg, type Night, Pitch, sceneSvg } from "./scene";
import { bannerHtml, garlandHtml, SEASON_QUOTES, skyArt, snowHtml } from "./season";
import { statsPageHtml, statTilesHtml, tallyHtml } from "./stats-page";
import { THEMES } from "./themes";

type View = "home" | "play" | "scorecard" | "answers" | "archive" | "free-hit" | "stats";

const CALL: Record<Tier, string> = {
  ootg: "Out of the ground!",
  six: "Six!",
  four: "Four!",
  two: "Two",
  single: "Single",
};
const colour = (m: BallMark | "miss") => `var(--t-${m})`;
const FLAVOUR: Record<string, string> = {
  Bowled: "Through the gate before you found an answer.",
  LBW: "Trapped in front. Plumb.",
  "Caught behind": "A thin edge through to the keeper.",
  "Caught at slip": "Edged, and taken at slip.",
  "Caught in the deep": "Went for it, and found the fielder on the rope.",
  "Caught & bowled": "Straight back to the bowler.",
  Stumped: "Down the track and beaten. The keeper did the rest.",
  "Run out": "Sent back, and short of the crease.",
  "Hit wicket": "Trod on your own stumps.",
  [TIMED_OUT]: "Never made it to the crease: no guesses in time.",
};

const LIGHTS_ON_MS = 1000;

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const mark = (b: Ball): BallMark | null =>
  !b.result ? null : b.result.kind === "out" ? "out" : b.result.tier;
/** Scorecard stats: headline numbers as tiles, every ball faced, then the way to the rest. */
function statsHtml(s: Stats): string {
  return `<section class="stats" aria-labelledby="stats-title">
      <h2 class="cat" id="stats-title">Your stats</h2>
      ${statTilesHtml(s)}
      <h3 class="sub">Every ball you've faced</h3>
      ${tallyHtml(s)}
      <button class="btn ghost wide stats-more" data-act="stats"><b>More stats</b><span class="stats-btn-sub">Strengths, form and personal bests</span></button>
    </section>`;
}

const statline = (s: Stats) =>
  `Played ${s.played} · Average ${s.average.toFixed(1)} · Best ${s.best} · Streak ${s.currentStreak}`;

// Removing and re-adding a class only restarts its CSS animation after a reflow in between.
function replay(el: Element | null, cls: string) {
  el?.classList.remove(cls);
  void (el as HTMLElement | null)?.offsetWidth;
  el?.classList.add(cls);
}

function fragment(html: string): Node {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstChild ?? document.createTextNode("");
}

const COPYRIGHT = "© 2026 Daniel Palmer. All rights reserved.";

const HOW_TO_PLAY = `<div class="sheet-backdrop">
  <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="htp-title">
    <h2 id="htp-title">How to play</h2>
    <p>Each ball is a cricket question with lots of right answers. You have <b>20 seconds</b>, or 15 for a <b>fast ball</b> and 25 for a <b>slower ball</b>.</p>
    <p><b>Your first right answer ends the ball, so think rare:</b></p>
    <ul class="ladder">${(["single", "two", "four", "six", "ootg"] as const)
      .map(
        (t) => `<li><span class="tier" data-t="${t}">${TIER_LABEL[t]}</span><b>${RUNS[t]}</b></li>`,
      )
      .join("")}</ul>
    <p>Wrong guesses are misses: they cost time, not runs. Run out of time and you're <b>out</b>.</p>
    <p>One over a day, the same for everyone. On Sundays there's a <b>Free Hit</b> too: guess a stat, like a player's career runs, just for fun.</p>
    <p class="credit">Questions are checked against <a href="https://en.wikipedia.org" target="_blank" rel="noopener">Wikipedia</a> and <a href="https://cricsheet.org" target="_blank" rel="noopener">Cricsheet</a>.</p>
    <p class="privacy">We count visits and overs played, anonymously: no cookies, no personal data.</p>
    <button class="btn wide" data-act="help-close">Got it</button>
  </section>
</div>`;

function whatsNew(items: NewsItem[]) {
  const list = items.map((n) => `<li><h3>${n.title}</h3><p>${n.body}</p></li>`).join("");
  return `<div class="sheet-backdrop">
  <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="news-title">
    <div class="news-head">${bowledBall("var(--muted)")}<h2 id="news-title">What's new</h2></div>
    <ul class="news">${list}</ul>
    <button class="btn wide" data-act="news-close">Got it</button>
  </section>
</div>`;
}

const BALL_NAMES = ["One", "Two", "Three", "Four", "Five", "Six"];
/** Balls are named, not numbered ("Ball Three"), like a commentator would. */
const ballName = (index: number) => BALL_NAMES[index] ?? String(index + 1);
/** "Ball two of six", in sentence case. */
const ballOfSix = (index: number) =>
  `Ball ${ballName(index).toLowerCase()} of ${ballName(BALLS_PER_INNINGS - 1).toLowerCase()}`;

/** Clipboard API where allowed (secure pages), else the older copy command, which also works on http. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

/** iOS browsers put Share in different places; name the one the player is using. */
export function iosInstallSteps(userAgent: string): string {
  const then = "then <b>Add to Home Screen</b>.";
  if (/CriOS/.test(userAgent))
    return `Tap the <b>Share</b> button in Chrome's address bar, ${then}`;
  if (/FxiOS/.test(userAgent)) return `Open Firefox's menu (☰), tap <b>Share</b>, ${then}`;
  if (/EdgiOS/.test(userAgent)) return `Open Edge's menu (…), tap <b>Share</b>, ${then}`;
  // In-app browsers (Google app, DuckDuckGo, Facebook, Instagram) also claim to be Safari.
  if (
    /Safari/.test(userAgent) &&
    !/(CriOS|FxiOS|EdgiOS|OPiOS|GSA|Ddg|FBAN|FBAV|Instagram)/.test(userAgent)
  ) {
    return `Tap the <b>Share</b> button in Safari, ${then}`;
  }
  return `Open your browser's <b>Share</b> menu, ${then}`;
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SECRET_HOLD_MS = 3000;
const UPDATE_CHECK_MS = 10 * 60_000;
const RELOADED_KEY = "stumped-reloaded-for";
/** The build last reloaded for, if within the last check interval (see reloadIfSafe). */
const recentlyReloadedFor = (): string | null => {
  try {
    const [build, at] = (sessionStorage.getItem(RELOADED_KEY) ?? "").split("|");
    return build && Date.now() - Number(at) < UPDATE_CHECK_MS ? build : null;
  } catch {
    return null;
  }
};
const APPEALS = new Set(["howzat", "howsthat", "hows that"].map(normalise));
/** Taps on the far stumps, within this long of each other, that knock the bails off. */
const STUMP_TAPS = 5;
const STUMP_TAP_GAP_MS = 600;

export class App {
  private readonly store = browserStore();
  private saved: Saved;
  private innings!: Innings;
  private view: View = "home";
  /** Index of a finished ball whose result panel is on screen. */
  private showing: number | null = null;
  private answersIndex = 0;
  /** Where and when a one-finger touch on the answers screen began. */
  private swipeStart: { x: number; y: number; t: number } | null = null;
  private readonly wheelSwipe = new WheelSwipe();
  private busy = false;
  private pitch: Pitch | null = null;
  /** Free Hit's shot, in the air or come to rest. */
  private flight: Flight | null = null;
  private raf = 0;
  private lastBeat = 0;
  private announced = new Set<number>();
  private countdown = 0;
  private newDayReady = false;
  private calloutTimer = 0;
  private renderedView: View | null = null;
  /** This render redraws the screen already showing (a format change, another tab's save). */
  private redraw = false;
  /** Chrome/Android's install prompt, held until the player taps "Add to home screen". */
  private installPrompt: InstallPromptEvent | null = null;
  private showInstallHelp = false;
  private helpOpen = false;
  /** Whether the home screen was last drawn in its "before launch" state. */
  private launchShown = false;
  /** Storage as last read or written by this tab. */
  private lastRaw: string | null = null;
  private readonly sound: Sound;
  private readonly matchers = new Map<string, Matcher>();
  /** Questions for the day in play, fetched from its day file. */
  private questions = new Map<string, PlayableQuestion>();
  private loadedPuzzle = 0;
  /** The loaded day's Free Hit question, if it's a Sunday with one. */
  private freeHit: FreeHitQuestion | null = null;
  /** For the stats page, fetched on its first visit: each day's questions and past Free Hits. */
  private facts: ((puzzle: number) => QuestionFacts[] | null) | null = null;
  private factsState: "idle" | "loading" | "failed" | "ready" = "idle";
  private readonly pastFreeHits = new Map<number, FreeHitQuestion>();
  /** Free Hits already asked for on this visit to the stats page, so a failure isn't retried in a loop. */
  private readonly freeHitsTried = new Set<number>();
  private freeHitsLoading = 0;
  private exporting = false;
  private exportStatus = "";
  private statsFrom: "home" | "scorecard" = "home";
  /** A new one each page load, not each redraw. */
  private readonly quote = pickQuote();
  /** `?theme=christmas` and friends: a season's home screen on any day, for testing. */
  private readonly seasonOverride = parseSeasonOverride(
    new URLSearchParams(location.search).get("theme"),
  );
  private readonly inUk = isUk(
    navigator.languages?.length ? navigator.languages : [navigator.language],
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  /** Pending long press on the innings total. */
  private holdTimer = 0;
  /**
   * Playing a day from the archive: `innings` is that day's, and today's stays in storage.
   * `archiveCounts`: this is the day's first play, so its score is recorded.
   */
  private archive = false;
  private archiveCounts = false;
  /** The newer deploy that's live, to reload into when it won't interrupt play. */
  private updateReady: string | null = null;
  private readonly idle = new HomeIdle(
    () => this.saved.theme,
    () =>
      this.view === "home" &&
      document.visibilityState === "visible" &&
      !this.freeze?.frozen &&
      // The loading and error screens are "home" too, without the home screen's content.
      !!this.root.querySelector(".home .formats") &&
      !this.root.querySelector(".sheet"),
  );
  private readonly freeze = new WinterFreeze(
    {
      canFreeze: () => !this.root.classList.contains("live") && !this.busy,
      onFreeze: () => {
        this.idle.stop();
        this.root.inert = true;
      },
      onSmash: () => {
        this.sound.unlock();
        this.sound.smash();
      },
      onThaw: () => {
        this.root.inert = false;
        if (this.view === "home" && !this.root.querySelector(".sheet")) this.idle.start();
      },
    },
    // `?freeze` freezes outside winter too, for testing.
    new URLSearchParams(location.search).has("freeze"),
  );

  constructor(
    private readonly root: HTMLElement,
    options = { countVisit: true },
  ) {
    this.saved = load(this.store);
    this.lastRaw = readRaw(this.store);
    this.sound = new Sound(this.saved.muted);
    root.addEventListener("click", (e) => this.onClick(e));
    root.addEventListener("submit", (e) => this.onSubmit(e));
    root.addEventListener("input", (e) => this.onInput(e));
    document.addEventListener("keydown", (e) => {
      // The keyboard's version of tapping to bring the Free Hit's ball down. Not a held-down Enter.
      if (this.busy && this.flight && !e.repeat && ["Enter", " ", "Escape"].includes(e.key))
        return this.flight.skip();
      if (
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) &&
        // With nothing focused, keys come from the body.
        this.onAnswers(e.target === document.body ? this.root : e.target)
      ) {
        e.preventDefault();
        return this.pageAnswers(e.key === "ArrowLeft" ? -1 : 1);
      }
      if (e.key !== "Escape") return;
      if (this.root.querySelector('[data-act="news-close"]')) this.closeNews();
      else if (this.root.querySelector(".sheet")) this.closeHelp();
    });
    // Another tab saved: adopt its state so two tabs can't restart or replay a ball.
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY && this.loadedPuzzle && !this.busy && this.sync()) this.render();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return this.idle.stop();
      this.checkDay();
      void this.checkForUpdate();
      if (this.view === "home" && !this.root.querySelector(".sheet")) this.idle.start();
    });
    window.setInterval(() => void this.checkForUpdate(), UPDATE_CHECK_MS);
    window.setInterval(() => this.checkDay(), 30_000);
    const onViewport = () => this.fitViewport();
    window.visualViewport?.addEventListener("resize", onViewport);
    window.visualViewport?.addEventListener("scroll", onViewport);
    window.addEventListener("resize", onViewport);
    onViewport();
    // With the keyboard up, iOS pans the page on any drag it isn't told to cancel (from the answer
    // box too), and the live layout follows the pan a frame late, so it jitters. A live ball already
    // fits what's visible, so one-finger drags are cancelled; pinch zoom is left alone.
    document.addEventListener(
      "touchmove",
      (e) => {
        if (this.root.classList.contains("live") && (e.touches?.length ?? 1) < 2)
          e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener(
      "touchstart",
      (e) => {
        const t = e.touches.length === 1 ? e.touches[0] : undefined;
        // Not on an overlay outside the screen (the winter ice), nor a pan while zoomed in.
        const ok = this.onAnswers(e.target) && (window.visualViewport?.scale ?? 1) <= 1;
        this.swipeStart = ok && t ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
      },
      { passive: true },
    );
    document.addEventListener("touchend", (e) => {
      const start = this.swipeStart;
      const t = e.changedTouches[0];
      this.swipeStart = null;
      // A second finger joining makes it a pinch, which touchstart already cleared.
      if (!start || !t || e.touches.length > 0 || this.view !== "answers") return;
      const step = swipeStep(t.clientX - start.x, t.clientY - start.y, e.timeStamp - start.t);
      if (step) this.pageAnswers(step);
    });
    document.addEventListener("touchcancel", () => {
      this.swipeStart = null;
    });
    document.addEventListener(
      "wheel",
      (e) => {
        if (!this.onAnswers(e.target) || e.ctrlKey) return;
        // Firefox reports lines, not pixels: a notch is 3, which has to clear WHEEL_MIN_PX.
        const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 1;
        const step = this.wheelSwipe.feed(e.deltaX * px, e.deltaY * px, e.timeStamp);
        if (step) this.pageAnswers(step);
      },
      { passive: true },
    );
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      this.installPrompt = e as InstallPromptEvent;
      if (this.loadedPuzzle && this.view === "home") this.render();
    });
    window.addEventListener("appinstalled", () => {
      this.installPrompt = null;
      if (this.loadedPuzzle && this.view === "home") this.render();
    });
    if (options.countVisit) countVisit();
    void this.boot();
  }

  /** Send an anonymous play count once per puzzle, remembering it in the save. */
  private countOnce(name: PlayEvent) {
    // Play counts are for the day's over, on its day.
    if (this.archive) return;
    const claim = claimEvent(
      eventKey(name, this.innings.puzzle),
      this.saved.counted,
      load(this.store).counted,
    );
    this.saved.counted = claim.counted;
    if (!claim.send) return;
    this.persist();
    countEvent(name, this.innings.puzzle);
  }

  /**
   * iOS doesn't shrink the page for the keyboard; it shrinks the visual viewport and pans it.
   * Exposing both lets a live ball's layout (#app.live) fit exactly what's visible.
   */
  private fitViewport() {
    const vv = window.visualViewport;
    const style = document.documentElement.style;
    style.setProperty("--vv-height", `${vv?.height ?? window.innerHeight}px`);
    style.setProperty("--vv-top", `${vv?.offsetTop ?? 0}px`);
  }

  /** Replaces the whole screen. The old pitch's animations go with it. */
  private screen(html: string) {
    this.pitch?.stop();
    this.pitch = null;
    this.flight?.stop();
    this.flight = null;
    this.root.innerHTML = html;
  }

  private async boot() {
    this.archive = false;
    this.screen(
      `<main class="home"><p class="loading" role="status">Loading today's over…</p></main>`,
    );
    try {
      await this.ensureDay(this.todayPuzzle());
      this.startDay();
      this.render();
    } catch {
      this.showLoadError();
    }
  }

  private async ensureDay(puzzle: number) {
    if (this.loadedPuzzle === puzzle) return;
    const bonus = loadFreeHit(puzzle);
    const questions = await loadDay(puzzle);
    // Only a player past the over needs the Free Hit yet; nobody else waits for it.
    const own = this.saved.innings;
    const needed = this.freeHitUnfinished(puzzle) || (own?.puzzle === puzzle && isComplete(own));
    const freeHit = needed ? await bonus : null;
    this.questions = new Map(questions.map((q) => [q.id, q]));
    this.freeHit = freeHit;
    this.loadedPuzzle = puzzle;
    if (!needed) void bonus.then((q) => this.addFreeHit(puzzle, q));
  }

  private todayPuzzle(): number {
    return Math.max(1, puzzleNumber(new Date(), schedule.launchDate));
  }

  private beforeLaunch(): boolean {
    return puzzleNumber(new Date(), schedule.launchDate) < 1;
  }

  /**
   * Re-read storage before acting. Returns true if another tab changed today's innings or this
   * day's Free Hit, in which case the caller should re-render instead of acting on stale state.
   */
  private sync(): boolean {
    // Compare the raw string, so blocked or full storage (which never changes) can't wipe the
    // in-memory state by looking like another tab's save.
    const raw = readRaw(this.store);
    if (raw === this.lastRaw) return false;
    this.lastRaw = raw;
    const fresh = load(this.store);
    // Not the innings: there is none yet if the first load failed.
    const puzzleNow = this.loadedPuzzle;
    const freeHitChanged =
      JSON.stringify(fresh.freeHits[puzzleNow]) !== JSON.stringify(this.saved.freeHits[puzzleNow]);
    const changed = JSON.stringify(fresh.innings) !== JSON.stringify(this.saved.innings);
    this.saved = fresh;
    this.sound.muted = fresh.muted;
    // Only adopt saves for the day whose questions are loaded; a new day goes through checkDay().
    if (changed && !this.archive && fresh.innings?.puzzle === this.loadedPuzzle) {
      const puzzle = this.loadedPuzzle;
      this.innings = this.loadInnings(fresh.innings, puzzle);
      this.showing = null;
      if (this.view === "play" && isComplete(this.innings)) this.view = "scorecard";
      // Another tab reset today's over (see resetToday).
      if (["scorecard", "answers", "free-hit"].includes(this.view) && !isComplete(this.innings)) {
        this.view = "home";
      }
    }
    return changed || freeHitChanged;
  }

  /** Midnight passed with the page open: move on, but never pull a finished scorecard away. */
  private async checkDay() {
    // The archive has no "today" to move on to; leaving it goes back to today's over.
    if (this.archive) return;
    if (this.view === "home" && this.loadedPuzzle && this.launchShown !== this.beforeLaunch()) {
      this.render();
    }
    if (!this.loadedPuzzle || this.todayPuzzle() === this.innings.puzzle || this.busy) return;
    if (this.view === "home") {
      if (!this.unfinishedOver()) await this.moveToToday();
    } else if (this.view === "scorecard" || this.view === "answers") {
      this.newDayReady = true;
      this.render();
    }
    // Mid-innings players finish yesterday's over; the check runs again afterwards.
  }

  private closeHelp() {
    const reopened = this.helpOpen;
    this.helpOpen = false;
    if (!this.saved.seenHelp) {
      this.saved.seenHelp = true;
      // A new player has just learnt the game as it is now: nothing in What's new is news to them.
      this.saved.seenNews = newsIds();
      this.persist();
    }
    this.render();
    // Back to where the player was: the button that opened it, or the main call to action.
    this.root
      .querySelector<HTMLButtonElement>(`[data-act="${reopened ? "help" : "walk"}"]`)
      ?.focus();
  }

  /** Marks every item seen, older ones past the cap too, so none turns up later. */
  private closeNews() {
    this.saved.seenNews = [...new Set([...this.saved.seenNews, ...newsIds()])];
    this.persist();
    this.render();
    this.root.querySelector<HTMLButtonElement>('[data-act="walk"]')?.focus();
  }

  private faceNext() {
    const ball = this.innings.balls[currentBallIndex(this.innings)];
    if (!ball) {
      this.view = "scorecard";
      return this.render();
    }
    if (ball.startedAt === undefined) {
      if (ball.index === 0) this.countOnce("started");
      this.setBall(startBall(ball, Date.now()));
    }
    this.view = "play";
    return this.render();
  }

  /** A started, unfinished over stays playable after midnight, even from the home screen. */
  private unfinishedOver(): boolean {
    return !isComplete(this.innings) && this.innings.balls.some((b) => b.startedAt !== undefined);
  }

  /** Background checks stay quiet when offline; a tap gets the "couldn't load" screen and a retry. */
  private async moveToToday(fromUser = false) {
    try {
      await this.ensureDay(this.todayPuzzle());
      this.startDay();
      this.render();
    } catch {
      if (fromUser) this.showLoadError();
    }
  }

  /** With `puzzle`, Try again retries that day (from the archive); otherwise it starts over. */
  private showLoadError(puzzle?: number) {
    const what = puzzle === undefined ? "today's over" : `over #${puzzle}`;
    const retry =
      puzzle === undefined ? 'data-act="retry"' : `data-act="play-day" data-day="${puzzle}"`;
    this.root.classList.remove("live");
    this.idle.stop();
    this.screen(`<main class="home"><p class="loading" role="alert">Couldn't load ${what}. Check your connection.</p>
      <button class="btn wide" ${retry}>Try again</button></main>`);
  }

  /** Needs the day's questions loaded (ensureDay) first. */
  private startDay() {
    this.newDayReady = false;
    const puzzle = this.loadedPuzzle;
    if (scheduleHasWrapped(puzzle, schedule)) {
      console.warn(
        `Stumped: puzzle #${puzzle} is past the end of the schedule; repeating earlier days.`,
      );
    }
    const before = this.saved.innings;
    this.innings = this.loadInnings(before, puzzle);
    // Midnight passed during yesterday's Free Hit: the archive can still go back to it.
    if (
      before &&
      before.puzzle < puzzle &&
      isComplete(before) &&
      this.freeHitUnfinished(before.puzzle) &&
      (!this.saved.archive || isComplete(this.saved.archive.innings))
    ) {
      this.saved.archive = { innings: before, counts: false };
      save(this.store, this.saved);
    }
    // Trying it out locally: each load is a new go, or it could only be seen once a day.
    if (forcedFreeHit() && freeHitDone(this.freeHitPlay())) {
      const { [puzzle]: _, ...others } = this.saved.freeHits;
      this.saved.freeHits = others;
      save(this.store, this.saved);
    }
    this.showing = null;
    this.view = "home";

    if (before?.puzzle === puzzle) {
      // A ball that ran out of time while the player was away: show them what happened.
      const timedOut = this.innings.balls.findIndex((b, i) => b.result && !before.balls[i]?.result);
      if (timedOut >= 0) {
        this.showing = timedOut;
        this.view = "play";
      } else if (isComplete(this.innings)) {
        // Back to a Free Hit left part-way, whether or not its time has run out since.
        this.view = this.freeHit && this.freeHitUnfinished(puzzle) ? "free-hit" : "scorecard";
      } else if (this.liveBall()) {
        this.view = "play";
      }
    }
    this.persist();
    // The last ball may have run out while the player was away.
    if (isComplete(this.innings)) this.countOnce("finished");
  }

  private persist() {
    const stored = load(this.store);
    this.saved.freeHits = mergeFreeHits(stored.freeHits, this.saved.freeHits);
    if (this.archive) {
      const history = { ...stored.history, ...this.saved.history };
      this.saved.history = this.archiveCounts
        ? recordArchiveInnings(history, this.innings)
        : history;
      this.saved.counted = [...new Set([...stored.counted, ...this.saved.counted])].slice(-60);
      this.saved.seenNews = [...new Set([...stored.seenNews, ...this.saved.seenNews])];
      // Today's innings belongs to today's play, maybe in another tab: leave it as stored.
      this.saved.innings = stored.innings ?? this.saved.innings;
      this.saved.archive = { innings: this.innings, counts: this.archiveCounts };
      save(this.store, this.saved);
      this.lastRaw = readRaw(this.store);
      return;
    }
    this.saved.archive = stored.archive;
    // A tab still finishing yesterday's over must not overwrite today's innings from another tab.
    const newer = !!stored.innings && stored.innings.puzzle > this.innings.puzzle;
    this.saved.history = { ...stored.history, ...recordInnings(this.saved.history, this.innings) };
    this.saved.counted = [...new Set([...stored.counted, ...this.saved.counted])].slice(-60);
    this.saved.seenNews = [...new Set([...stored.seenNews, ...this.saved.seenNews])];
    this.saved.innings = newer ? stored.innings : this.innings;
    save(this.store, this.saved);
    this.lastRaw = readRaw(this.store);
  }

  /** Needs the puzzle's questions loaded: each ball's time comes from its delivery. */
  private loadInnings(saved: Innings | null, puzzle: number): Innings {
    const ids = questionIdsFor(puzzle, schedule);
    const times = ids.map((id) => deliveryMs(this.questions.get(id)?.delivery));
    return loadToday(saved, puzzle, ids, Date.now(), times);
  }

  /** Shown on the Face ball button, so the player knows what's coming before tapping it. */
  private hint(ball: Ball): string {
    return deliveryHint(this.questions.get(ball.questionId)?.delivery);
  }

  private question(ball: Ball): PlayableQuestion {
    const q = this.questions.get(ball.questionId);
    if (!q) throw new Error(`Unknown question ${ball.questionId}`);
    return q;
  }

  private matcher(q: PlayableQuestion): Matcher {
    let m = this.matchers.get(q.id);
    if (!m) {
      m = createMatcher(q);
      this.matchers.set(q.id, m);
    }
    return m;
  }

  private liveBall(): Ball | null {
    const b = this.innings.balls[currentBallIndex(this.innings)];
    return b && b.startedAt !== undefined && !b.result ? b : null;
  }

  private setBall(ball: Ball) {
    this.innings = replaceBall(this.innings, ball);
    this.persist();
  }

  /**
   * A page left open (a home-screen app, a browser tab) keeps running the code it loaded. Ask the
   * site which build is live; if it's newer, reload at the next screen that isn't part of a ball.
   */
  private async checkForUpdate() {
    if (import.meta.env.DEV || this.updateReady) return;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, {
        cache: "no-store",
      });
      const { build } = (await res.json()) as { build?: unknown };
      if (typeof build !== "string" || build === __BUILD_ID__ || recentlyReloadedFor() === build)
        return;
      this.updateReady = build;
    } catch {
      // Offline or mid-deploy: try again next time.
      return;
    }
    this.reloadIfSafe();
  }

  /** Never during a ball, its result or an archive over: only home, today's scorecard or the archive list. */
  private reloadIfSafe(): boolean {
    const safe =
      this.view === "archive" ||
      (!this.archive && (this.view === "home" || this.view === "scorecard"));
    if (!this.updateReady || this.busy || !safe) return false;
    // The build in the URL stops the browser or GitHub's CDN serving a cached copy. If the old
    // page comes back anyway, wait a check interval before trying again rather than looping.
    try {
      sessionStorage.setItem(RELOADED_KEY, `${this.updateReady}|${Date.now()}`);
    } catch {
      // Storage blocked: the URL still busts the cache.
    }
    const url = new URL(window.location.href);
    url.searchParams.set("v", this.updateReady);
    window.location.replace(url);
    return true;
  }

  private render() {
    if (this.reloadIfSafe()) return;
    window.clearTimeout(this.holdTimer);
    this.stopLoop();
    window.clearInterval(this.countdown);
    this.root.classList.remove("live");
    document.body.className = `theme-${this.saved.theme}`;
    if (this.view === "answers" && !canRevealAnswers(this.innings)) this.view = "scorecard";
    // A new screen starts at the top; re-rendering the same screen keeps the player's place.
    this.redraw = this.view === this.renderedView;
    if (!this.redraw) window.scrollTo(0, 0);
    this.renderedView = this.view;
    if (this.view === "home") {
      this.screen(this.homeHtml());
      // The sheet is modal: keep keyboard focus inside it and the page behind out of reach.
      const sheet = this.root.querySelector(".sheet");
      if (sheet) {
        this.root.querySelector("main")?.setAttribute("inert", "");
        sheet.querySelector<HTMLButtonElement>(".btn.wide")?.focus();
      }
    } else if (this.view === "play") this.renderPlay();
    else if (this.view === "free-hit") this.renderFreeHit();
    else if (this.view === "scorecard") this.renderScorecard();
    else if (this.view === "archive") this.screen(this.archiveHtml());
    else if (this.view === "stats") this.renderStats();
    else this.screen(this.answersHtml());
    // A sheet over home stops the wait; closing it starts a fresh one.
    if (this.view === "home" && !this.root.querySelector(".sheet")) this.idle.start();
    else this.idle.stop();
  }

  private scoreHtml() {
    const { runs, wickets } = total(this.innings);
    return `<div class="score" role="img" aria-label="Score ${runs} for ${wickets}">${runs}<span>/${wickets}</span></div>`;
  }

  private topBar(withScore: boolean, withChip = true) {
    const label = THEMES[this.saved.theme].label;
    // No format switching mid-ball: it would spend the player's clock.
    const chip = withChip
      ? `<button class="chip" data-act="cycle" aria-label="Format: ${label}. Change format">${label}</button>`
      : `<span class="grow"></span>`;
    return `<header class="top"><button class="logo" data-act="home" aria-label="Stumped: home">Stumped</button>
      ${chip}
      ${withScore ? this.scoreHtml() : ""}<button class="icon" data-act="mute" aria-pressed="${this.saved.muted}" aria-label="${this.saved.muted ? "Unmute" : "Mute"}">${this.saved.muted ? "🔇" : "🔊"}</button></header>`;
  }

  private pips(now: number) {
    const items = this.innings.balls.map((b, i) => {
      const m = mark(b);
      const label = m
        ? `Ball ${ballName(i)}: ${m === "out" ? "out" : TIER_LABEL[m]}`
        : `Ball ${ballName(i)}`;
      if (m) {
        return `<i role="img" data-t="${m}" aria-label="${label}">${m === "out" ? "W" : RUNS[m]}</i>`;
      }
      return `<i role="img"${i === now ? ' class="now" aria-current="step"' : ""} aria-label="${label}"></i>`;
    });
    return `<div class="pips">${items.join("")}</div>`;
  }

  private homeHtml() {
    const date = new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date());
    const started = this.innings.balls.some((b) => b.startedAt !== undefined);
    this.launchShown = this.beforeLaunch();
    const cta = this.beforeLaunch()
      ? `First over on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" }).format(new Date(`${schedule.launchDate}T00:00:00`))}`
      : isComplete(this.innings)
        ? "Scorecard"
        : started
          ? "Resume innings"
          : "Walk out to bat";
    const stats = computeStats(this.saved.history, this.innings.puzzle);
    const stat = stats.played
      ? `<button class="btn ghost stats-link" data-act="stats"><b>View your stats</b><span class="stats-btn-sub">${statline(stats)}</span></button>`
      : "";
    const formats = THEME_KEYS.map((k) => {
      const t = THEMES[k];
      return `<button data-theme="${k}" aria-pressed="${k === this.saved.theme}" style="background:${t.swatch[0]};box-shadow:inset 0 -6px ${t.swatch[1]}">${t.label}<small>${t.blurb}</small></button>`;
    }).join("");
    const now = new Date();
    const day = this.seasonDay(now);
    const season = day && seasonOf(day);
    const [quote, by] = season ? SEASON_QUOTES[season] : this.quote;
    let top = `<h1 class="big logo" aria-label="Stumped">${[..."Stumped"].map((l) => `<span class="l" aria-hidden="true">${l}</span>`).join("")}</h1><div class="date">#${this.innings.puzzle} · ${date}</div>${day ? bannerHtml(day, now) : ""}`;
    if (season === "christmas") top = `${snowHtml()}${garlandHtml()}${top}`;
    if (season === "newyear") top = `<div class="sky">${skyArt()}${top}</div>`;
    return `<main class="home${season ? ` season-${season}` : ""}">${top}
      <ul><li>1 over, 6 questions</li><li>Right answers get you runs</li><li>The rarer the answers, the bigger the shot</li></ul>
      <div class="cat" id="formats-label">Choose your format</div>
      <div class="formats" role="group" aria-labelledby="formats-label">${formats}</div>
      <figure class="quote"><blockquote>“${quote}”</blockquote><figcaption>${by}</figcaption></figure>
      <div class="grow"></div><button class="btn wide" data-act="walk"${this.beforeLaunch() ? " disabled" : ""}>${cta}</button>
      <div class="home-links"><button class="btn ghost" data-act="help">How to play</button>${
        this.beforeLaunch() ? "" : `<button class="btn ghost" data-act="archive">Archive</button>`
      }</div>${stat}${this.installHtml()}<footer class="copyright">${COPYRIGHT}</footer></main>
      ${this.sheetHtml()}`;
  }

  /** How to play comes first: a new player never gets What's new. */
  private sheetHtml() {
    if (this.helpOpen || !this.saved.seenHelp) return HOW_TO_PLAY;
    const news = unseenNews(this.saved.seenNews);
    return news.length ? whatsNew(news) : "";
  }

  private dayLabel(puzzle: number): string {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(puzzleDate(puzzle, schedule.launchDate));
  }

  /** Every day so far, newest first, with the player's first score on each. */
  private archiveHtml() {
    const today = this.todayPuzzle();
    const todayStarted =
      this.saved.innings?.puzzle === today &&
      this.saved.innings.balls.some((b) => b.startedAt !== undefined);
    const rows = Array.from({ length: Math.max(0, today) }, (_, i) => today - i).map((p) => {
      const rec = this.saved.history[p];
      const resumable = !!this.archivePlay(p) || (p !== today && p === this.ownOverPuzzle());
      const label =
        p === today && !rec
          ? todayStarted
            ? "Resume"
            : "Play"
          : resumable
            ? "Resume"
            : rec
              ? "Play again"
              : "Play";
      const score = rec
        ? `${rec.runs}/${rec.wickets}${rec.archive ? " · from the archive" : ""}`
        : "Not played";
      return `<li><div class="day"><b>#${p} · ${this.dayLabel(p)}${p === today ? " · Today" : ""}</b><span>${score}</span></div>
        <button class="btn${rec ? " ghost" : ""}" data-act="play-day" data-day="${p}" aria-label="${label}: #${p}">${label}</button></li>`;
    });
    return `${this.topBar(false)}<main class="card archive"><h2 class="cat">The archive</h2>
      <p class="archive-note">Play any day so far. Your first go on a day counts in your stats (not your streak); replays don't change it.</p>
      <ul class="days">${rows.join("")}</ul></main>`;
  }

  /**
   * The over normal play goes back to: today's, or one started before midnight and not finished,
   * which stays playable on its own terms (see unfinishedOver).
   */
  private ownOverPuzzle(): number {
    const today = this.todayPuzzle();
    const stored = this.saved.innings;
    const unfinished =
      !!stored &&
      stored.puzzle < today &&
      !isComplete(stored) &&
      stored.balls.some((b) => b.startedAt !== undefined);
    return unfinished && stored ? stored.puzzle : today;
  }

  private archivePlay(puzzle: number) {
    const a = this.saved.archive;
    if (a?.innings.puzzle !== puzzle) return null;
    const resumable = isComplete(a.innings)
      ? this.freeHitUnfinished(puzzle)
      : a.innings.balls.some((b) => b.startedAt !== undefined);
    return resumable ? a : null;
  }

  /** Bumped by each archive navigation, so a slow day load can't take over after the player moved on. */
  private navigation = 0;

  private async loadDayFor(puzzle: number): Promise<boolean> {
    const nav = ++this.navigation;
    if (this.loadedPuzzle !== puzzle) {
      this.root.classList.remove("live");
      this.screen(
        `<main class="home"><p class="loading" role="status">Loading #${puzzle}…</p></main>`,
      );
    }
    try {
      await this.ensureDay(puzzle);
    } catch {
      if (nav === this.navigation) this.showLoadError(puzzle);
      return false;
    }
    return nav === this.navigation;
  }

  private async playDay(puzzle: number) {
    const today = this.todayPuzzle();
    if (puzzle < 1 || puzzle > today) return;
    // Today's first play, or an over begun on its own day, is the real thing, streak and all. Once
    // finished it's a replay like any other day's, or "Play again" would just reopen the scorecard.
    const live =
      !this.saved.history[puzzle] && (puzzle === today || puzzle === this.ownOverPuzzle());
    if (!(await this.loadDayFor(puzzle))) return;
    this.sound.unlock();
    if (live) {
      this.archive = false;
      this.startDay();
      if (this.view === "home") this.view = "play";
      return this.render();
    }
    const resume = this.archivePlay(puzzle);
    this.archive = true;
    this.archiveCounts = resume ? resume.counts : !this.saved.history[puzzle];
    this.innings = this.loadInnings(resume?.innings ?? null, puzzle);
    // A ball that ran out of time while the player was away: show them what happened.
    const timedOut = resume
      ? this.innings.balls.findIndex((b, i) => b.result && !resume.innings.balls[i]?.result)
      : -1;
    this.showing = timedOut >= 0 ? timedOut : null;
    const toFreeHit = resume && isComplete(resume.innings) && this.freeHit;
    this.view = toFreeHit ? "free-hit" : "play";
    this.persist();
    this.render();
  }

  /** Back to the player's own over, on the home screen or the archive list. */
  private async leaveArchive(view: "home" | "archive") {
    // Stay in archive mode until today's questions are in: a failed load must not leave the
    // archive day running as if it were today's over.
    if (!(await this.loadDayFor(this.ownOverPuzzle()))) return;
    this.archive = false;
    this.startDay();
    // startDay may want to show a ball that timed out while the player was in the archive.
    if (this.showing === null) this.view = view;
    this.render();
  }

  private seasonDay(now = new Date()): SeasonDay | null {
    return seasonDay(now, this.inUk, this.seasonOverride);
  }

  /** The players wear Santa hats at Christmas. */
  private hats(): boolean {
    const day = this.seasonDay();
    return !!day && seasonOf(day) === "christmas";
  }

  private night(): boolean {
    // Dev server only: ?night forces the night scene for trying it out by day.
    return (
      isNight(new Date()) ||
      (import.meta.env.DEV && new URLSearchParams(location.search).has("night"))
    );
  }

  /** The pitch, and the panel under it that the ball's question and result go in. */
  private pitchHtml(night?: Night) {
    return `<div class="scene">${sceneSvg(this.saved.theme, night, this.hats())}
        <div class="track" id="track" aria-hidden="true"><div class="bar" id="bar"></div></div>
        <div class="callout" id="callout" aria-hidden="true"></div></div>
      <section class="panel" id="panel" aria-live="polite"></section>
      <div class="sr-only" id="announce" aria-live="assertive"></div>`;
  }

  private startPitch() {
    const svg = this.root.querySelector<SVGSVGElement>(".scene svg");
    this.pitch = svg ? new Pitch(svg) : null;
  }

  private renderPlay() {
    const idx = this.showing ?? currentBallIndex(this.innings);
    const ball = this.innings.balls[idx];
    if (!ball) {
      this.view = "scorecard";
      return this.render();
    }
    const live = this.showing === null && ball.startedAt !== undefined && !ball.result;
    const night = this.night();
    // The lights come on as the player walks out to the first ball, never during a timed one, and
    // only once: redrawing that screen keeps them on.
    const dark =
      night && !this.redraw && idx === 0 && this.showing === null && ball.startedAt === undefined;
    this.screen(`${this.topBar(true, !live)}${this.pips(this.showing === null ? idx : -1)}
      ${this.pitchHtml(dark ? "dark" : night ? "lit" : undefined)}`);
    this.startPitch();
    if (dark) this.pitch?.lightsOn(LIGHTS_ON_MS);
    this.renderPanel(idx, ball);
  }

  private renderPanel(idx: number, ball: Ball) {
    const panel = this.root.querySelector<HTMLElement>("#panel");
    if (!panel) return;
    this.root.classList.remove("live");
    const last = idx === BALLS_PER_INNINGS - 1;

    if (this.showing !== null && ball.result) {
      const r = ball.result;
      const misses = ball.misses.length
        ? plural(ball.misses.length, "miss", "misses")
        : "No misses";
      this.setBar(
        r.kind === "hit" ? timeLeft(ball, (ball.startedAt ?? 0) + r.ms) : 0,
        ballMs(ball),
      );
      if (r.kind === "hit") {
        this.callout(CALL[r.tier], r.tier, false);
        panel.innerHTML = `<div class="res"><div class="call${r.tier === "ootg" ? " long" : ""}" style="color:${colour(r.tier)}">${CALL[r.tier]}</div>
          <p class="what"><b>${esc(r.answer)}</b></p><p class="meta">+${plural(r.runs, "run", "runs")} · ${misses}</p></div>`;
      } else {
        this.callout(r.dismissal, "out", false);
        panel.innerHTML = `<div class="res"><div class="call" style="color:${colour("out")}">Out!</div>
          <p class="what"><b>${esc(r.dismissal)}</b>: ${esc(FLAVOUR[r.dismissal] ?? "")}</p><p class="meta">${misses}</p></div>`;
      }
      const next = this.innings.balls[idx + 1];
      // Straight into the next ball: one tap, and its question still only appears once faced.
      return last || !next
        ? this.wideButton(panel, "next", "See scorecard")
        : this.wideButton(
            panel,
            "face-next",
            `Face ball ${ballName(idx + 1).toLowerCase()}`,
            this.hint(next),
          );
    }

    if (ball.startedAt === undefined) {
      // The question isn't put on the page until the ball is faced and its timer is running.
      this.setBar(ballMs(ball), ballMs(ball));
      // The umpire's call, in the same card as a result, so ball one looks like balls two to six.
      panel.innerHTML = `<div class="res ready"><div class="call">Play!</div></div>`;
      return this.wideButton(
        panel,
        "face",
        `Face ball ${ballName(idx).toLowerCase()}`,
        this.hint(ball),
      );
    }

    const q = this.question(ball);
    // iOS ignores autocomplete="off" and reads a prompt starting "Name a…" as a name field, offering
    // the player's contact card. Safari leaves fields with "search" in their name alone.
    panel.innerHTML = `<div class="q"><div class="cat">Ball ${ballName(idx)} · ${esc(q.category)}</div><h2 id="prompt">${esc(q.prompt)}</h2></div>
      <form class="ans" id="ansForm" autocomplete="off"><input id="guess" name="search-answer" aria-labelledby="prompt" placeholder="Type an answer…"
        autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="${MAX_GUESS}"><button class="btn" type="submit">Swing</button></form>
      <div class="misses" id="misses" aria-label="Misses">${ball.misses.map((m) => `<span>${esc(m)}</span>`).join("")}</div>
      <div class="hint" id="hint"></div>`;
    this.root.classList.add("live");
    // Never a live ball under the ice (one started in another tab, say).
    this.freeze.thaw();
    this.pitch?.bowl(Date.now() - (ball.startedAt ?? Date.now()), ballMs(ball));
    this.root.querySelector<HTMLInputElement>("#guess")?.focus();
    this.startLoop(ball);
  }

  private wideButton(panel: HTMLElement, act: string, label: string, sub?: string) {
    const extra = sub ? `<span class="sub">${esc(sub)}</span>` : "";
    panel.insertAdjacentHTML(
      "afterend",
      `<div class="grow"></div><button class="btn wide" data-act="${act}">${label} ${extra}</button>`,
    );
    this.root.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)?.focus();
  }

  private callout(text: string, m: BallMark | "miss", animate = true) {
    const el = this.root.querySelector<HTMLElement>("#callout");
    if (!el) return;
    el.textContent = text;
    el.style.setProperty("--c", colour(m));
    el.classList.toggle("long", text.length > 12);
    window.clearTimeout(this.calloutTimer);
    if (animate) replay(el, "show");
    else el.classList.add("show");
    // A miss is only a moment; it shouldn't sit over the pitch while the player types again.
    if (m === "miss")
      this.calloutTimer = window.setTimeout(() => el.classList.remove("show"), 1000);
  }

  private announce(text: string) {
    const el = this.root.querySelector<HTMLElement>("#announce");
    if (el) el.textContent = text;
  }

  private setBar(msLeft: number, total = BALL_MS) {
    const bar = this.root.querySelector<HTMLElement>("#bar");
    // Quantised to 40 steps to match the 8-bit look.
    if (bar) bar.style.width = `${(Math.ceil((msLeft / total) * 40) / 40) * 100}%`;
    const track = this.root.querySelector("#track");
    track?.classList.toggle("low", msLeft > 0 && msLeft <= 10_000);
    // Last 5 seconds: thicker and striped, so it reads without colour or sound.
    track?.classList.toggle("final", msLeft > 0 && msLeft <= 5000);
  }

  private freeHitPlay(): FreeHitPlay | undefined {
    return this.saved.freeHits[this.innings.puzzle];
  }

  private freeHitUnfinished(puzzle: number): boolean {
    const play = this.saved.freeHits[puzzle];
    return !!play && !freeHitDone(play);
  }

  /** A Free Hit that didn't load with the over gets another chance once the over is done. */
  private async retryFreeHit() {
    const puzzle = this.loadedPuzzle;
    this.addFreeHit(puzzle, await loadFreeHit(puzzle));
  }

  /**
   * Takes a question that arrived after its day did. The card is slotted into a scorecard already
   * on screen, as drawing it all again would lose the player's place.
   */
  private addFreeHit(puzzle: number, q: FreeHitQuestion | null) {
    if (!q || this.freeHit || this.loadedPuzzle !== puzzle) return;
    this.freeHit = q;
    const total = this.root.querySelector("#flip");
    if (this.view !== "scorecard" || !total) return;
    this.settleFreeHit();
    total.after(fragment(this.freeHitCardHtml(q)));
    const share = this.root.querySelector("#shareText");
    if (share) share.textContent = this.shareText();
  }

  private freeHitCardHtml(q: FreeHitQuestion) {
    const today = this.innings.puzzle === this.todayPuzzle();
    return freeHitCard(q, this.freeHitPlay(), today);
  }

  private setFreeHit(play: FreeHitPlay) {
    this.saved.freeHits = { ...this.saved.freeHits, [this.innings.puzzle]: play };
    this.persist();
  }

  /** Ends a Free Hit whose time ran out while the player was elsewhere. */
  private settleFreeHit() {
    const play = this.freeHitPlay();
    if (!play) return;
    const now = tickFreeHit(play, Date.now());
    if (now !== play) this.setFreeHit(now);
  }

  private faceFreeHit() {
    if (!this.freeHitPlay()) this.setFreeHit({ startedAt: Date.now() });
    this.view = "free-hit";
    this.render();
  }

  /** Sunday's bonus ball, from the scorecard: ready, live, then its result. */
  private renderFreeHit() {
    const q = this.freeHit;
    if (!q || !isComplete(this.innings)) {
      this.view = "scorecard";
      return this.render();
    }
    this.settleFreeHit();
    const play = this.freeHitPlay();
    const live = !!play && !freeHitDone(play);
    this.screen(`${this.topBar(false, !live)}${this.pitchHtml(this.night() ? "lit" : undefined)}`);
    this.startPitch();
    const panel = this.root.querySelector<HTMLElement>("#panel");
    if (!panel) return;
    if (!play) {
      this.setBar(FREE_HIT_MS, FREE_HIT_MS);
      panel.innerHTML = freeHitReady();
      return this.wideButton(panel, "free-hit-face", "Face the free hit", FREE_HIT_HINT);
    }
    if (freeHitDone(play)) {
      if (play.guess !== null) this.newFlight(q, play.guess)?.still();
      return this.showFreeHitResult(q, play.guess);
    }
    panel.innerHTML = freeHitQuestion(q);
    this.root.classList.add("live");
    this.freeze.thaw();
    this.pitch?.bowl(Date.now() - play.startedAt, FREE_HIT_MS);
    this.root.querySelector<HTMLInputElement>("#guess")?.focus();
    this.startFreeHitLoop();
  }

  private startFreeHitLoop() {
    this.stopLoop();
    this.startBeat();
    const frame = () => {
      const play = this.freeHitPlay();
      if (!play || freeHitDone(play)) return;
      const now = Date.now();
      this.beat(freeHitTimeLeft(play, now), FREE_HIT_MS);
      const typed = this.root.querySelector<HTMLInputElement>("#guess")?.value;
      const ticked = tickFreeHit(play, now, typed);
      if (freeHitDone(ticked)) {
        this.setFreeHit(ticked);
        return void this.resolveFreeHit(ticked.guess);
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private newFlight(q: FreeHitQuestion, guess: number): Flight | null {
    const scene = this.root.querySelector<HTMLElement>(".scene");
    if (!scene) return null;
    const { mark, runs } = freeHitBand(guess, q.answer);
    this.root.querySelector("#track")?.remove();
    this.flight = new Flight(scene, {
      theme: this.saved.theme,
      night: this.night(),
      hats: this.hats(),
      mark,
      guess,
      answer: q.answer,
      onProgress: (t, ms) => {
        // The crowd plays on after the result has replaced the reel.
        const reel = this.root.querySelector("#panel [aria-hidden] #reel");
        if (reel) reel.textContent = spin(q.answer, t, ms);
      },
      onStrike: () => this.sound.crack(),
      onLand: () => {
        this.callout(freeHitCall(guess, q.answer), mark);
        this.announce(freeHitSpoken(q, guess));
        if (runs) this.sound.hit(runs);
        else this.sound.out();
      },
    });
    return this.flight;
  }

  private async resolveFreeHit(guess: number | null) {
    const q = this.freeHit;
    const panel = this.root.querySelector<HTMLElement>("#panel");
    if (!q || !panel || this.busy) return;
    this.busy = true;
    this.stopLoop();
    this.root.classList.remove("live");
    if (guess === null) {
      this.setBar(0);
      this.sound.out();
      this.callout(TIMED_OUT, "out");
      this.announce(freeHitSpoken(q, guess));
      await this.pitch?.out(TIMED_OUT);
    } else {
      panel.innerHTML = `<div aria-hidden="true">${freeHitReveal(q, guess, "?")}</div>`;
      const flight = this.newFlight(q, guess);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        flight?.still();
        this.announce(freeHitSpoken(q, guess));
        const { runs } = freeHitBand(guess, q.answer);
        if (runs) this.sound.hit(runs);
        else this.sound.out();
      } else {
        void this.pitch?.hit("two");
        await flight?.play();
      }
    }
    this.busy = false;
    if (this.sync()) return this.render();
    if (this.view !== "free-hit") return;
    this.root.querySelector(".top")?.replaceWith(fragment(this.topBar(false)));
    this.showFreeHitResult(q, guess);
  }

  private showFreeHitResult(q: FreeHitQuestion, guess: number | null) {
    const panel = this.root.querySelector<HTMLElement>("#panel");
    if (!panel) return;
    const { mark } = freeHitBand(guess, q.answer);
    if (guess === null) this.setBar(0);
    this.callout(guess === null ? TIMED_OUT : freeHitCall(guess, q.answer), mark, false);
    panel.innerHTML = freeHitResult(q, guess);
    this.wideButton(panel, "back", "See scorecard");
  }

  /** Sunday numbers of the Free Hits the player has finished, keyed by puzzle. */
  private finishedFreeHits(): [number, number][] {
    return Object.entries(this.saved.freeHits).flatMap(([puzzle, play]) => {
      const n = freeHitDone(play) ? freeHitNumber(Number(puzzle), schedule.launchDate) : null;
      return n === null ? [] : [[Number(puzzle), n] as [number, number]];
    });
  }

  private async loadStatsFacts() {
    this.factsState = "loading";
    this.facts = await loadFacts().catch(() => null);
    this.factsState = this.facts ? "ready" : "failed";
    if (this.view === "stats") this.render();
  }

  /** Each visit tries once more for any finished Free Hit it doesn't have, such as today's. */
  private async loadPastFreeHits() {
    const missing = this.finishedFreeHits()
      .map(([, n]) => n)
      .filter((n) => !this.pastFreeHits.has(n) && !this.freeHitsTried.has(n));
    if (!missing.length) return;
    for (const n of missing) this.freeHitsTried.add(n);
    this.freeHitsLoading += 1;
    await Promise.all(
      missing.map(async (n) => {
        const q = await loadFreeHitNumber(n);
        if (q) this.pastFreeHits.set(n, q);
      }),
    );
    this.freeHitsLoading -= 1;
    if (this.view === "stats") this.render();
  }

  private renderStats() {
    const stats = computeStats(this.saved.history, this.todayPuzzle());
    const goes: FreeHitGo[] = this.finishedFreeHits().flatMap(([puzzle, n]) => {
      const question = this.pastFreeHits.get(n);
      const guess = this.saved.freeHits[puzzle]?.guess;
      return question && guess !== undefined ? [{ question, guess }] : [];
    });
    const page = statsPageHtml({
      stats,
      insights: computeInsights(
        this.saved.history,
        this.facts ?? (() => null),
        schedule.launchDate,
      ),
      questions:
        this.factsState === "ready" ? "ready" : this.factsState === "failed" ? "failed" : "loading",
      freeHit: goes.length ? freeHitInsights(goes) : null,
      dayLabel: (p) => `#${p} · ${this.dayLabel(p)}`,
      back: this.statsFrom === "scorecard" ? "Back to scorecard" : "Back home",
      // Sharing needs the tap that asked for it to be recent, so nothing is fetched after it.
      exportReady:
        (this.factsState === "ready" || this.factsState === "failed") && !this.freeHitsLoading,
      exportStatus: this.exportStatus,
    });
    this.screen(`${this.topBar(false)}<main class="card stats-page">${page}</main>`);
    if (this.factsState === "idle") void this.loadStatsFacts();
    void this.loadPastFreeHits();
  }

  private renderScorecard() {
    if (this.freeHit) this.settleFreeHit();
    else void this.retryFreeHit();
    const { runs, wickets } = total(this.innings);
    const boundaries = this.innings.balls.filter((b) =>
      ["four", "six", "ootg"].includes(mark(b) ?? ""),
    ).length;
    const rows = this.innings.balls
      .map((b, i) => {
        const q = this.question(b);
        const m = mark(b) ?? "out";
        const what =
          b.result?.kind === "hit"
            ? esc(b.result.answer)
            : `<i>${esc(b.result?.kind === "out" ? b.result.dismissal : "")}</i>`;
        const label = m === "out" ? "Out" : TIER_LABEL[m];
        return `<tr><td class="n">${i + 1}</td><td>${what}<div class="qq">${esc(q.category)}</div><div class="tt"><span class="tier" data-t="${m}">${label}</span></div></td>
          <td class="r">${b.result?.runs ?? 0}</td></tr>`;
      })
      .join("");
    const stats = computeStats(
      this.saved.history,
      this.archive ? this.todayPuzzle() : this.innings.puzzle,
    );
    const first = this.saved.history[this.innings.puzzle];
    const archiveHead = this.archive
      ? `<div class="archive-head"><div class="cat">Archive · #${this.innings.puzzle} · ${this.dayLabel(this.innings.puzzle)}</div>${
          this.archiveCounts
            ? ""
            : `<p class="practice">Replay: your first score${first ? ` of ${first.runs}/${first.wickets}` : ""} stands.</p>`
        }</div>`
      : "";
    const next = this.archive
      ? `<button class="btn wide scorecard-archive" data-act="to-archive">Back to the archive</button>`
      : `<div class="next">Next innings in <span id="countdown">${formatCountdown(msUntilNextPuzzle(new Date()))}</span></div>
        <button class="btn ghost wide scorecard-archive" data-act="to-archive">Archive</button>`;
    this.screen(`${this.topBar(false)}<main class="card">${this.newDayBanner()}${archiveHead}
      <div class="total flip" id="flip"><div class="flip-inner">
        <div class="face"><div class="lbl">Innings total</div><div class="big" id="total">${runs}/${wickets}</div>
        <div class="lbl">1 over · ${plural(boundaries, "boundary", "boundaries")}</div></div>
      </div>${runs === 0 ? `<div class="duck" aria-hidden="true">${duckSvg()}</div>` : ""}</div>
      ${this.freeHit ? this.freeHitCardHtml(this.freeHit) : ""}
      ${this.pips(-1)}<table aria-label="Scorecard">${rows}</table>
      <div class="share" id="shareText">${esc(this.shareText())}</div>
      <div class="two"><button class="btn" data-act="share">Share</button><button class="btn ghost" data-act="answers">Answers</button></div>
      <div class="toast" id="toast" role="status"></div>
      ${next}
      ${statsHtml(stats)}
      </main>`);
    this.armSecretReset();
    if (this.archive) return;
    this.countdown = window.setInterval(() => {
      const ms = msUntilNextPuzzle(new Date());
      const el = this.root.querySelector("#countdown");
      if (el) el.textContent = formatCountdown(ms);
      if (this.todayPuzzle() !== this.innings.puzzle && !this.newDayReady) this.checkDay();
    }, 1000);
  }

  /**
   * Owner's back door: holding the innings total for 3 s flips it to reveal a reset button.
   * Deliberately unadvertised; anyone reading the source can find it, which is fine for a casual game.
   */
  private armSecretReset() {
    const flip = this.root.querySelector<HTMLElement>("#flip");
    // Only for today's over: after midnight the open scorecard is yesterday's, whose record stays.
    if (!flip || this.archive || this.innings.puzzle !== this.todayPuzzle()) return;
    let start: { x: number; y: number } | null = null;
    const cancel = () => {
      window.clearTimeout(this.holdTimer);
      start = null;
    };
    flip.addEventListener("pointerdown", (e) => {
      cancel();
      // One finger or the main mouse button; a pinch's second finger would leave a timer behind.
      // A back face still turning away doesn't count as open.
      if (!e.isPrimary || e.button !== 0 || flip.querySelector(".back:not(.closing)")) return;
      start = { x: e.clientX, y: e.clientY };
      this.holdTimer = window.setTimeout(() => this.flipTotal(true), SECRET_HOLD_MS);
    });
    flip.addEventListener("pointermove", (e) => {
      // A scroll or drag isn't a hold.
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
      flip.addEventListener(type, cancel);
    }
    flip.addEventListener("contextmenu", (e) => {
      if (start) e.preventDefault();
    });
  }

  /** The back is only added when flipped, so it's invisible to screen readers and tests until then. */
  private flipTotal(open: boolean) {
    const flip = this.root.querySelector<HTMLElement>("#flip");
    const inner = flip?.querySelector<HTMLElement>(".flip-inner");
    const front = inner?.querySelector<HTMLElement>(".face");
    if (!flip || !inner || !front) return;
    front.inert = open;
    if (open) {
      inner.querySelector(".back")?.remove();
      inner.insertAdjacentHTML(
        "beforeend",
        `<div class="face back"><button class="btn" data-act="reset-day">Reset today</button><button class="btn ghost" data-act="unflip">Cancel</button></div>`,
      );
      inner.querySelector<HTMLButtonElement>(".back button")?.focus({ preventScroll: true });
      // Next frame, so the newly added back face turns over rather than appearing already flipped.
      requestAnimationFrame(() => flip.classList.add("flipped"));
      return;
    }
    flip.classList.remove("flipped");
    const back = inner.querySelector<HTMLElement>(".back");
    if (back) {
      back.inert = true;
      back.classList.add("closing");
      // Leave the back in place until it has turned away.
      window.setTimeout(() => back.remove(), 500);
    }
    // Without preventScroll, focusing Share jumps the page down on a phone.
    this.root
      .querySelector<HTMLButtonElement>('[data-act="share"]')
      ?.focus({ preventScroll: true });
  }

  private logoKnocked = false;

  /** Easter egg: tapping the home logo bowls a ball into it and the letters fly off like bails. */
  private knockLogo() {
    const logo = this.root.querySelector<HTMLElement>(".home .logo");
    if (!logo || this.logoKnocked) return;
    this.logoKnocked = true;
    this.sound.unlock();
    const letters = [...logo.querySelectorAll<HTMLElement>(".l")];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const done = () => {
      this.logoKnocked = false;
    };
    if (reduce) {
      this.sound.crack();
      void logo
        .animate([{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }], { duration: 600 })
        .finished.then(done, done);
      return;
    }
    const box = logo.getBoundingClientRect();
    const ball = document.createElement("div");
    ball.className = "logo-ball";
    ball.setAttribute("aria-hidden", "true");
    logo.append(ball);
    // In from low on the left, striking the middle of the word.
    const hitX = box.width / 2;
    const hitY = box.height / 2;
    const flight = ball.animate(
      [
        { transform: `translate(${-box.width / 2}px, ${box.height}px)` },
        { transform: `translate(${hitX}px, ${hitY}px)` },
      ],
      { duration: 260, easing: "linear", fill: "forwards" },
    );
    const gone = () => {
      // Held last frames would keep the ball alive after it's gone.
      for (const a of ball.getAnimations()) a.cancel();
      ball.remove();
    };
    void flight.finished.then(() => {
      this.sound.crack();
      ball
        .animate(
          [
            { transform: `translate(${hitX}px, ${hitY}px)`, opacity: 1 },
            { transform: `translate(${hitX + 60}px, ${hitY - 40}px)`, opacity: 0 },
          ],
          { duration: 300, fill: "forwards" },
        )
        .finished.then(gone, gone);
      const flying = letters.map((el, i) => {
        // Letters nearer the impact fly harder; each side flies its own way.
        const centre = el.offsetLeft + el.offsetWidth / 2;
        const side = centre < hitX ? -1 : 1;
        const near = 1 - Math.min(1, Math.abs(centre - hitX) / (box.width / 2));
        const dx = side * (40 + near * 80 + Math.random() * 30);
        const up = 50 + near * 70 + Math.random() * 30;
        const spin = side * (120 + Math.random() * 360);
        return el.animate(
          [
            { transform: "none", opacity: 1 },
            {
              transform: `translate(${dx * 0.6}px, ${-up}px) rotate(${spin * 0.5}deg)`,
              offset: 0.4,
            },
            { transform: `translate(${dx}px, ${up * 0.6}px) rotate(${spin}deg)`, opacity: 0 },
          ],
          { duration: 900, delay: i * 15, easing: "ease-out", fill: "forwards" },
        );
      });
      void Promise.all(flying.map((a) => a.finished))
        .then(() => new Promise((r) => setTimeout(r, 500)))
        .then(() =>
          Promise.all(
            letters.map((el, i) => {
              for (const a of el.getAnimations()) a.cancel();
              return el.animate(
                [
                  { transform: "translateY(-12px)", opacity: 0 },
                  { transform: "none", opacity: 1 },
                ],
                { duration: 250, delay: i * 40, easing: "ease-out", fill: "backwards" },
              ).finished;
            }),
          ),
        )
        .then(done, done);
    }, done);
  }

  private stumpTaps: number[] = [];

  /** Easter egg: five quick taps on the far stumps knock the bails off, even mid-ball. */
  private tapStumps() {
    // Not while a result is playing out, where flying bails would look like a dismissal.
    if (this.busy) return;
    const now = Date.now();
    const last = this.stumpTaps.at(-1);
    this.stumpTaps =
      last !== undefined && now - last <= STUMP_TAP_GAP_MS ? [...this.stumpTaps, now] : [now];
    if (this.stumpTaps.length < STUMP_TAPS) return;
    this.stumpTaps = [];
    this.callout("Howzat!", "ootg");
    // Unlike a real result it mustn't stay over the pitch.
    this.calloutTimer = window.setTimeout(
      () => this.root.querySelector("#callout")?.classList.remove("show"),
      1500,
    );
    this.announce("Howzat! The bails are off.");
    this.sound.cheer();
    void this.pitch?.knockBails();
    // Keep the keyboard up if a ball is live.
    if (this.root.classList.contains("live"))
      this.root.querySelector<HTMLInputElement>("#guess")?.focus();
  }

  /** Clears today's over and its stats entry, so it can be played again. */
  private resetToday() {
    const puzzle = this.innings.puzzle;
    if (puzzle !== this.todayPuzzle()) return;
    const stored = load(this.store);
    const { [puzzle]: _, ...history } = { ...stored.history, ...this.saved.history };
    const { [puzzle]: __, ...freeHits } = { ...stored.freeHits, ...this.saved.freeHits };
    // A replay of today begun before the reset would otherwise come back as "Resume".
    const archive = this.saved.archive?.innings.puzzle === puzzle ? null : this.saved.archive;
    this.saved = { ...this.saved, history, innings: null, archive, freeHits };
    save(this.store, this.saved);
    this.lastRaw = readRaw(this.store);
    this.startDay();
    this.render();
  }

  /** Android/Chrome gets the real install prompt; iPhone gets instructions, as Safari has no prompt. */
  private installMode(): "prompt" | "ios" | null {
    const installed =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (installed) return null;
    if (this.installPrompt) return "prompt";
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    return ios && window.matchMedia("(pointer: coarse)").matches ? "ios" : null;
  }

  private installHtml() {
    const mode = this.installMode();
    if (!mode) return "";
    const help =
      mode === "ios" && this.showInstallHelp
        ? `<p class="install-help" role="status">${iosInstallSteps(navigator.userAgent)}</p>`
        : "";
    return `<button class="btn ghost install" data-act="install" aria-expanded="${mode === "ios" ? this.showInstallHelp : "false"}">Add to home screen</button>${help}`;
  }

  private async install() {
    if (this.installPrompt) {
      const prompt = this.installPrompt;
      this.installPrompt = null;
      await prompt.prompt();
      await prompt.userChoice.catch(() => undefined);
    } else {
      this.showInstallHelp = !this.showInstallHelp;
    }
    this.render();
  }

  private newDayBanner() {
    return this.newDayReady
      ? `<div class="newday" role="status"><span>Today's over is ready</span><button class="btn" data-act="newday">Play</button></div>`
      : "";
  }

  private shareText() {
    // A replayed day says nothing about the player's streak.
    const streak = this.archive
      ? 0
      : computeStats(this.saved.history, this.innings.puzzle).currentStreak;
    return shareText(
      this.innings,
      new URL(import.meta.env.BASE_URL, window.location.origin).href,
      streak,
      this.freeHitMark(),
    );
  }

  private freeHitMark(): BallMark | Bullseye | undefined {
    const play = this.freeHitPlay();
    return this.freeHit && freeHitDone(play)
      ? (bullseye(play.guess, this.freeHit.answer) ??
          freeHitBand(play.guess, this.freeHit.answer).mark)
      : undefined;
  }

  /** Whether an input event belongs to the answers screen, not to anything laid over it like the winter ice. */
  private onAnswers(target: EventTarget | null) {
    return this.view === "answers" && !this.freeze.frozen && this.root.contains(target as Node);
  }

  private pageAnswers(step: number) {
    const index = Math.min(BALLS_PER_INNINGS - 1, Math.max(0, this.answersIndex + step));
    if (index === this.answersIndex) return;
    this.answersIndex = index;
    this.render();
  }

  private answersHtml() {
    const ball = this.innings.balls[this.answersIndex] as Ball;
    const q = this.question(ball);
    const mine = ball.result?.kind === "hit" ? ball.result.answer : null;
    const groups = TIERS.map((t) => {
      const list = q.answers
        .filter((a) => a.tier === t)
        .map((a) =>
          a.name === mine
            ? `<span class="mine">✓ ${esc(a.name)}</span>`
            : `<span>${esc(a.name)}</span>`,
        )
        .join("");
      return `<div class="group"><div class="gh"><span class="tier" data-t="${t}">${TIER_LABEL[t]}</span><span>${plural(RUNS[t], "run", "runs")}</span></div>
        <div class="alist">${list}</div></div>`;
    }).join("");
    return `${this.topBar(true)}<main class="card">${this.newDayBanner()}
      <div class="pager"><button class="btn ghost" data-act="prev" aria-label="Previous ball" ${this.answersIndex === 0 ? "disabled" : ""}>‹</button>
        <span>${ballOfSix(this.answersIndex)}</span>
        <button class="btn ghost" data-act="nextq" aria-label="Next ball" ${this.answersIndex === BALLS_PER_INNINGS - 1 ? "disabled" : ""}>›</button></div>
      <div class="cat">${esc(q.category)}</div><h2 class="aq">${esc(q.prompt)}</h2>${groups}
      <button class="btn wide answers-back" data-act="back">Back to scorecard</button></main>`;
  }

  private startBeat() {
    this.lastBeat = Date.now();
    this.announced.clear();
  }

  /** A live clock's bar, spoken warnings and pulse. Called every frame. */
  private beat(left: number, length: number) {
    this.setBar(left, length);
    for (const secs of [10, 5]) {
      if (left <= secs * 1000 && left > 0 && !this.announced.has(secs)) {
        this.announced.add(secs);
        this.announce(`${secs} seconds left`);
      }
    }
    const now = Date.now();
    const interval = left <= 5000 ? 250 : left <= 10_000 ? 500 : 1000;
    if (left > 0 && now - this.lastBeat >= interval) {
      this.lastBeat = now;
      this.sound.pulse(left);
      replay(this.root.querySelector("#track"), "pulse");
    }
  }

  private startLoop(ball: Ball) {
    this.stopLoop();
    this.startBeat();
    const frame = () => {
      const now = Date.now();
      const current = this.innings.balls[ball.index];
      if (!current || current.result) return;
      this.beat(timeLeft(current, now), ballMs(current));
      const typed = this.root.querySelector<HTMLInputElement>("#guess")?.value ?? "";
      const ticked = tick(
        current,
        now,
        // An appeal is never a guess (see onSubmit), even with the clock run down.
        APPEALS.has(normalise(typed))
          ? undefined
          : { text: typed, match: this.matcher(this.question(current)) },
      );
      if (ticked.result) {
        this.setBall(ticked);
        void this.resolve(ticked);
        return;
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private stopLoop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private async resolve(ball: Ball) {
    if (!ball.result || this.busy) return;
    this.busy = true;
    this.stopLoop();
    this.root
      .querySelectorAll<HTMLInputElement | HTMLButtonElement>("#ansForm input, #ansForm button")
      .forEach((el) => {
        el.disabled = true;
      });
    const r = ball.result;
    if (r.kind === "hit") {
      this.sound.hit(r.runs);
      this.callout(CALL[r.tier], r.tier);
      this.announce(`${CALL[r.tier]} ${r.answer}, ${plural(r.runs, "run", "runs")}`);
      await this.pitch?.hit(r.tier);
    } else {
      this.setBar(0);
      this.sound.out();
      this.callout(r.dismissal, "out");
      this.announce(`Out, ${r.dismissal}`);
      await this.pitch?.out(r.dismissal);
    }
    this.busy = false;
    if (isComplete(this.innings)) this.countOnce("finished");
    // Storage events are ignored while animating; catch up on anything another tab did meanwhile.
    if (this.sync()) return this.render();
    if (this.view !== "play") return;
    this.showing = ball.index;
    // Score and pips are swapped in place so the pitch animation isn't reset.
    this.root.querySelector(".top")?.replaceWith(fragment(this.topBar(true)));
    this.root.querySelector(".pips")?.replaceWith(fragment(this.pips(-1)));
    const shown = this.innings.balls[ball.index];
    if (shown) this.renderPanel(ball.index, shown);
  }

  private onSubmit(e: Event) {
    const form = e.target as HTMLFormElement;
    if (form.id === "freeHitForm") return this.onFreeHitSubmit(e, form);
    if (form.id !== "ansForm") return;
    e.preventDefault();
    const input = form.querySelector<HTMLInputElement>("#guess");
    if (this.busy) return;
    if (this.sync()) return this.render();
    const ball = this.liveBall();
    if (!input || !ball) return;
    const text = input.value;
    if (APPEALS.has(normalise(text))) {
      // Easter egg: an appeal isn't a guess. The clock keeps running, though.
      input.value = "";
      this.callout("Howzat!", "miss");
      this.announce("Howzat!");
      this.sound.groan();
      input.focus();
      return;
    }
    const { ball: next, outcome } = guess(
      ball,
      text,
      this.matcher(this.question(ball)),
      Date.now(),
    );
    const hint = this.root.querySelector("#hint");
    if (outcome === "empty" || outcome === "closed") return;
    this.setBall(next);
    if (outcome === "repeat") {
      if (hint) hint.textContent = "Already tried that one";
      replay(form, "shake");
      input.select();
      return;
    }
    if (outcome === "miss") {
      input.value = "";
      if (hint) hint.textContent = "";
      this.root
        .querySelector("#misses")
        ?.insertAdjacentHTML("beforeend", `<span>${esc(next.misses.at(-1) ?? "")}</span>`);
      this.sound.miss();
      this.callout("Miss", "miss");
      this.announce(`Miss: ${text.trim()}`);
      this.pitch?.miss();
      input.focus();
      return;
    }
    void this.resolve(next);
  }

  private onFreeHitSubmit(e: Event, form: HTMLFormElement) {
    e.preventDefault();
    if (this.busy) return;
    if (this.sync()) return this.render();
    const play = this.freeHitPlay();
    const typed = form.querySelector<HTMLInputElement>("#guess")?.value ?? "";
    if (!play || freeHitDone(play)) return;
    if (parseGuess(typed) === null) {
      const hint = this.root.querySelector("#hint");
      if (hint) hint.textContent = "Type a number first";
      return replay(form, "shake");
    }
    const done = playFreeHit(play, typed);
    this.setFreeHit(done);
    void this.resolveFreeHit(done.guess ?? null);
  }

  /** Puts the commas in as the number's typed, keeping the cursor after the same digit. */
  private onInput(e: Event) {
    const input = e.target as HTMLInputElement;
    if (!input.closest("#freeHitForm")) return;
    const before = input.value
      .slice(0, input.selectionStart ?? undefined)
      .replace(/\D/g, "").length;
    const n = parseGuess(input.value);
    input.value = n === null ? "" : formatNumber(n);
    let at = 0;
    for (let seen = 0; seen < before && at < input.value.length; at++)
      if (/\d/.test(input.value[at] ?? "")) seen++;
    input.setSelectionRange(at, at);
  }

  private onClick(e: Event) {
    if (this.busy && this.flight && !(e.target as Element).closest?.("button"))
      return this.flight.skip();
    if ((e.target as Element).closest?.('[data-part="stumps-hit"]')) return this.tapStumps();
    if ((e.target as Element).closest?.(".home .logo")) return this.knockLogo();
    const target = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!target) return;
    // Re-read storage first. Ball actions on stale state stop and redraw; navigation carries on.
    const act = target.dataset.act ?? "";
    if (
      !this.busy &&
      act !== "mute" &&
      this.sync() &&
      ["face", "face-next", "next", "free-hit", "free-hit-face"].includes(act)
    ) {
      return this.render();
    }
    const theme = target.dataset.theme;
    if (theme && (THEME_KEYS as readonly string[]).includes(theme)) {
      this.saved.theme = theme as Saved["theme"];
      this.persist();
      return this.render();
    }
    switch (act) {
      case "install":
        return void this.install();
      case "newday":
        return void this.moveToToday(true);
      case "retry":
        return void this.boot();
      case "walk":
        if (this.beforeLaunch()) return;
        if (this.todayPuzzle() !== this.innings.puzzle && !this.unfinishedOver()) {
          return void this.moveToToday(true);
        }
        this.sound.unlock();
        this.view = isComplete(this.innings) ? "scorecard" : "play";
        return this.render();
      case "face":
        this.sound.unlock();
        return this.faceNext();
      case "face-next":
        this.showing = null;
        this.sound.unlock();
        return this.faceNext();
      case "free-hit":
        this.sound.unlock();
        this.view = "free-hit";
        return this.render();
      case "free-hit-face":
        this.sound.unlock();
        return this.faceFreeHit();
      case "help":
        this.helpOpen = true;
        return this.render();
      case "help-close":
        return this.closeHelp();
      case "news-close":
        return this.closeNews();
      case "next":
        this.showing = null;
        this.view = isComplete(this.innings) ? "scorecard" : "play";
        return this.render();
      case "cycle": {
        if (this.busy) return;
        const i = THEME_KEYS.indexOf(this.saved.theme);
        this.saved.theme = THEME_KEYS[(i + 1) % THEME_KEYS.length] ?? "hundred";
        this.persist();
        return this.render();
      }
      case "mute": {
        const fresh = load(this.store);
        fresh.muted = !this.saved.muted;
        save(this.store, fresh);
        this.lastRaw = readRaw(this.store);
        this.saved.muted = fresh.muted;
        this.sound.muted = fresh.muted;
        target.setAttribute("aria-pressed", String(this.saved.muted));
        target.setAttribute("aria-label", this.saved.muted ? "Unmute" : "Mute");
        target.textContent = this.saved.muted ? "🔇" : "🔊";
        return;
      }
      case "share":
        return void this.share();
      case "reset-day":
        return this.resetToday();
      case "unflip":
        return this.flipTotal(false);
      case "answers":
        this.answersIndex = 0;
        this.view = "answers";
        return this.render();
      case "prev":
      case "nextq": {
        this.pageAnswers(act === "prev" ? -1 : 1);
        // The redraw drops focus; keep it on the pager, on the other button once this one hides.
        const pager = [`[data-act="${act}"]`, '[data-act="prev"]', '[data-act="nextq"]']
          .map((s) => this.root.querySelector<HTMLButtonElement>(s))
          .find((b) => b && !b.disabled);
        return pager?.focus({ preventScroll: true });
      }
      case "archive":
        this.view = "archive";
        return this.render();
      case "play-day":
        return void this.playDay(Number(target.dataset.day));
      case "to-archive":
        if (this.archive) return void this.leaveArchive("archive");
        this.view = "archive";
        return this.render();
      case "home":
        if (this.busy) return;
        if (this.archive) return void this.leaveArchive("home");
        this.navigation += 1;
        this.showing = null;
        this.view = "home";
        return this.render();
      case "back":
        this.view = "scorecard";
        return this.render();
      case "stats":
        this.statsFrom = this.view === "scorecard" ? "scorecard" : "home";
        if (this.factsState === "failed") this.factsState = "idle";
        this.freeHitsTried.clear();
        this.exportStatus = "";
        this.view = "stats";
        return this.render();
      case "stats-back":
        this.view = this.statsFrom;
        return this.render();
      case "stats-export":
        return void this.exportData();
    }
  }

  private async exportData() {
    if (this.exporting) return;
    const finished = this.finishedFreeHits();
    const freeHits = finished.flatMap(([puzzle, n]) => {
      const question = this.pastFreeHits.get(n);
      const guess = this.saved.freeHits[puzzle]?.guess;
      return question && guess !== undefined ? [{ puzzle, question, guess }] : [];
    });
    const csv = historyCsv(
      this.saved.history,
      this.facts ?? (() => null),
      freeHits,
      schedule.launchDate,
    );
    const name = `stumped-${isoDate(new Date())}.csv`;
    const file = new File([csv], name, { type: "text/csv" });
    const left = [
      ...(this.facts ? [] : ["question details"]),
      ...(freeHits.length < finished.length ? ["some Free Hits"] : []),
    ];
    const note = left.length ? ` Left out, as they couldn't load: ${left.join(" and ")}.` : "";
    const say = (msg: string) => {
      this.exportStatus = msg;
      const el = this.root.querySelector("#export-status");
      if (el) el.textContent = msg;
    };
    say(note.trim());
    if (navigator.canShare?.({ files: [file] })) {
      this.exporting = true;
      try {
        await navigator.share({ files: [file], title: "Stumped data" });
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      } finally {
        this.exporting = false;
      }
    }
    // Firefox and some desktop browsers can't share files: save it instead.
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    say(`Saved to your downloads.${note}`);
  }

  private async share() {
    const text = this.shareText();
    const toast = this.root.querySelector("#toast");
    const say = (msg: string) => {
      if (toast) toast.textContent = msg;
    };
    // The share sheet only exists on secure (https) pages, so plain-http copies fall through.
    const data = { title: "Stumped", text };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    say(
      (await copyText(text))
        ? "Copied: paste it anywhere to share"
        : "Copy the text above to share",
    );
  }
}
