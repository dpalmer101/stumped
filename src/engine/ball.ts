import { pickDismissal } from "./dismissal";
import { type Matcher, normalise } from "./match";
import { BALL_MS, RUNS, type Tier } from "./types";

export type BallResult =
  | { kind: "hit"; answer: string; tier: Tier; runs: number; ms: number }
  | { kind: "out"; dismissal: string; runs: 0 };

export interface Ball {
  puzzle: number;
  index: number;
  questionId: string;
  /** How long the ball lasts; absent on balls saved before deliveries, which had BALL_MS. */
  timeMs?: number;
  startedAt?: number;
  misses: string[];
  result?: BallResult;
}

export type GuessOutcome = "hit" | "miss" | "repeat" | "empty" | "out" | "closed";

/** Longest guess kept; the longest accepted answer is well under this. */
export const MAX_GUESS = 60;

export function newBall(
  puzzle: number,
  index: number,
  questionId: string,
  timeMs: number = BALL_MS,
): Ball {
  return { puzzle, index, questionId, timeMs, misses: [] };
}

/** The part of a ball its clock needs, so Free Hit can keep time the same way. */
export type Timed = Pick<Ball, "startedAt" | "timeMs">;

export const ballMs = (ball: Timed): number => ball.timeMs ?? BALL_MS;

export function startBall(ball: Ball, now: number): Ball {
  if (ball.startedAt !== undefined) return ball;
  return { ...ball, startedAt: now };
}

const CLOCK_DRIFT_MS = 5000;

export function timeLeft(ball: Timed, now: number): number {
  const total = ballMs(ball);
  if (ball.startedAt === undefined) return total;
  // A clock set back must not buy extra time; a few seconds of drift between tabs or devices is fine.
  if (now < ball.startedAt - CLOCK_DRIFT_MS) return 0;
  return Math.min(total, Math.max(0, total - (now - ball.startedAt)));
}

function dismiss(ball: Ball): Ball {
  const dismissal = pickDismissal(ball.puzzle, ball.index, ball.misses.length);
  return { ...ball, result: { kind: "out", dismissal, runs: 0 } };
}

/**
 * Resolve the ball as out if its time has run out. Safe to call every frame. `typed` is what's
 * still in the answer box: it's played as a last guess, as the clock hit zero, so the player
 * needn't race to press the button. A right answer scores; anything else is a miss, then out.
 */
export function tick(ball: Ball, now: number, typed?: { text: string; match: Matcher }): Ball {
  if (ball.result || ball.startedAt === undefined || timeLeft(ball, now) > 0) return ball;
  if (!typed) return dismiss(ball);
  const last = guess(ball, typed.text, typed.match, ball.startedAt + ballMs(ball) - 1).ball;
  return last.result ? last : dismiss(last);
}

export function guess(
  ball: Ball,
  text: string,
  match: Matcher,
  now: number,
): { ball: Ball; outcome: GuessOutcome } {
  if (ball.result || ball.startedAt === undefined) return { ball, outcome: "closed" };

  // Pressed just as time ran out: played as if typed when the clock hit zero, as tick would have.
  const expired = tick(ball, now, { text, match });
  if (expired.result)
    return { ball: expired, outcome: expired.result.kind === "hit" ? "hit" : "out" };

  const key = normalise(text);
  if (!key) return { ball, outcome: "empty" };

  const answer = match(text);
  if (answer) {
    const result: BallResult = {
      kind: "hit",
      answer: answer.name,
      tier: answer.tier,
      runs: RUNS[answer.tier],
      ms: now - ball.startedAt,
    };
    return { ball: { ...ball, result }, outcome: "hit" };
  }

  if (ball.misses.some((m) => normalise(m) === key)) return { ball, outcome: "repeat" };
  const shown = text.trim().replace(/\s+/g, " ").slice(0, MAX_GUESS);
  return { ball: { ...ball, misses: [...ball.misses, shown] }, outcome: "miss" };
}
