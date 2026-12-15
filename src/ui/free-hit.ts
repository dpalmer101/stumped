import {
  type Bullseye,
  bullseye,
  FREE_HIT_BANDS,
  FREE_HIT_MS,
  type FreeHitPlay,
  type FreeHitQuestion,
  formatNumber,
  freeHitBand,
  freeHitDone,
  percentOff,
  percentText,
} from "../engine/free-hit";
import type { BallMark } from "../engine/stats";
import { TIER_LABEL } from "../engine/types";

const FREE_HIT_CALL: Record<BallMark, string> = {
  ootg: "Out of the ground!",
  six: "Six!",
  four: "Four!",
  two: "Two",
  single: "Single",
  out: "Caught!",
};
const BULLSEYE_CALL: Record<Bullseye, string> = { exact: "Spot on!", one: "One off!" };

/** What's shouted when the ball comes down. */
export const freeHitCall = (guess: number, answer: number): string => {
  const perfect = bullseye(guess, answer);
  return perfect ? BULLSEYE_CALL[perfect] : FREE_HIT_CALL[freeHitBand(guess, answer).mark];
};
const label = (m: BallMark) => (m === "out" ? "Caught" : TIER_LABEL[m]);
const runs = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;
const SECONDS = FREE_HIT_MS / 1000;

/** On the scorecard: the way in, or how it went. Questions are our own copy, so need no escaping. */
export function freeHitCard(
  q: FreeHitQuestion,
  play: FreeHitPlay | undefined,
  today: boolean,
): string {
  if (!freeHitDone(play)) {
    return `<section class="free-hit-card" aria-labelledby="free-hit-title"><div class="cat">${today ? "It's Sunday" : "Sunday's bonus ball"}</div>
      <h2 class="free-hit-name" id="free-hit-title">Free Hit</h2>
      <p>One more ball, and you can't be out. Guess a number: the closer you are, the further it goes.</p>
      <button class="btn" data-act="free-hit">${play ? "Back to" : "Take"} the Free Hit</button></section>`;
  }
  const band = freeHitBand(play.guess, q.answer);
  const special = bullseye(play.guess, q.answer);
  const perfect = special && BULLSEYE_CALL[special].replace("!", "");
  const off =
    play.guess === null ? "Timed out" : `${percentText(percentOff(play.guess, q.answer))} off`;
  const tier = play.guess === null ? "No shot" : (perfect ?? label(band.mark));
  return `<section class="free-hit-card done" aria-labelledby="free-hit-title"><div><h2 class="free-hit-name" id="free-hit-title">Free Hit</h2>
    <p>${q.prompt} <b>${formatNumber(q.answer)}</b></p><p>${play.guess === null ? "" : `You said ${formatNumber(play.guess)} · `}${off}</p>
    <span class="tier" data-t="${band.mark}">${tier}</span></div><b class="free-hit-runs">${band.runs}</b></section>`;
}

export const freeHitReady =
  (): string => `<div class="free-hit-ready"><div class="cat">Sunday's bonus ball</div>
  <h2 class="free-hit-name">Free Hit</h2>
  <p>You won't know this one. Take your best guess: the closer you are, the bigger the shot.</p>
  <ul class="ladder">${FREE_HIT_BANDS.map((b) => `<li><span class="tier" data-t="${b.mark}">${label(b.mark)}</span><span>within ${b.within}%</span></li>`).join("")}</ul></div>`;

export const FREE_HIT_HINT = `One guess · ${SECONDS} seconds`;

export const freeHitQuestion = (q: FreeHitQuestion): string =>
  `<div class="q"><div class="cat">Free Hit</div><h2 id="prompt">${q.prompt}</h2></div>
    <form class="ans" id="freeHitForm" autocomplete="off"><div class="num"><input id="guess" name="search-number" inputmode="numeric" aria-labelledby="prompt" aria-describedby="unit"
      placeholder="Best guess…" autocomplete="off" enterkeyhint="go" maxlength="12"><span class="unit" id="unit">${q.unit}</span></div><button class="btn" type="submit">Swing</button></form>
    <div class="hint" id="hint" role="status">One guess. Make it count.</div>`;

/** While the ball's in the air: the answer's digits spin, so they're kept from screen readers. */
export const freeHitReveal = (q: FreeHitQuestion, guess: number | null, answer: string): string =>
  `<div class="reveal">${guess === null ? "" : `<div><span>Your guess</span><b class="figure">${formatNumber(guess)}</b></div>`}<div><span>The answer, in ${q.unit}</span><b class="figure" id="reel">${answer}</b></div></div>`;

/** A catch or a time-out costs nothing, as off a real free hit. */
const NOT_OUT = "Not out: it's a free hit";

const singular = (unit: string) => unit.replace(/(ch)es$|s$/, "$1");

/** "7.2% too high (1,892 runs)", in words that don't need the colours. */
function verdict(q: FreeHitQuestion, guess: number | null): string {
  if (guess === null) return `No guess in ${SECONDS} seconds`;
  const gap = Math.abs(guess - q.answer);
  if (gap === 0) return "Exactly right. How did you know that?";
  if (gap === 1)
    return `Just <b>1 ${singular(q.unit)}</b> too ${guess > q.answer ? "high" : "low"}. Agonising!`;
  return `<b>${percentText(percentOff(guess, q.answer))}</b> too ${guess > q.answer ? "high" : "low"} (${formatNumber(gap)} ${q.unit})`;
}

export function freeHitResult(q: FreeHitQuestion, guess: number | null): string {
  const band = freeHitBand(guess, q.answer);
  const call = guess === null ? "Timed out!" : freeHitCall(guess, q.answer);
  return `${freeHitReveal(q, guess, formatNumber(q.answer))}
    <div class="free-hit-verdict"><div class="free-hit-call${call.length > 12 ? " long" : ""}" style="color:var(--t-${band.mark})">${call}</div>
    <p>${verdict(q, guess)}</p><p>${band.runs ? `+${runs(band.runs)}` : NOT_OUT}</p></div>`;
}

export function freeHitSpoken(q: FreeHitQuestion, guess: number | null): string {
  const band = freeHitBand(guess, q.answer);
  const call = guess === null ? "Timed out." : freeHitCall(guess, q.answer);
  return `${call} The answer is ${formatNumber(q.answer)} ${q.unit}. ${verdict(q, guess).replace(/<[^>]+>/g, "")}. ${band.runs ? runs(band.runs) : NOT_OUT}.`;
}

/** Digits settle from the left as the ball flies, the last of them only as it lands. */
export function spin(answer: number, t: number, ms: number): string {
  if (t >= 1) return formatNumber(answer);
  const digits = String(answer);
  const settled = Math.floor(t * (digits.length - 1));
  const tick = Math.floor(ms / 70);
  const shown = [...digits].map((d, i) => (i < settled ? d : ((tick * 7 + i * 3) % 9) + 1));
  return formatNumber(Number(shown.join("")));
}
