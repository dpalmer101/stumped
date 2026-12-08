/** Little scenes that cross the home screen after half a minute sitting on it. */
export const IDLE_KINDS = ["pigeons", "roller", "ball", "wave", "dog"] as const;
export type IdleKind = (typeof IDLE_KINDS)[number];

/** How long the home screen has to sit there before each one. */
export const IDLE_MS = 30_000;

/**
 * Deals the scenes in shuffled rounds, so every one shows before any shows again, and a new round
 * never starts with the one the last round ended on.
 */
export class IdleCycle {
  private deck: IdleKind[] = [];
  private last: IdleKind | null = null;

  constructor(private readonly random: () => number = Math.random) {}

  next(): IdleKind {
    if (!this.deck.length) this.deck = this.shuffle();
    const kind = this.deck.shift() as IdleKind;
    this.last = kind;
    return kind;
  }

  private shuffle(): IdleKind[] {
    const deck = [...IDLE_KINDS];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j] as IdleKind, deck[i] as IdleKind];
    }
    if (deck[0] === this.last) deck.push(deck.shift() as IdleKind);
    return deck;
  }
}
