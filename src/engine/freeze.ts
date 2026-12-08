/** In winter a screen left alone frosts over, until the player smashes the ice. */

/** How long a screen has to be left alone before it freezes. */
export const FREEZE_MS = 60_000;

/** December to the end of February, on the player's local date. */
export const isWinter = (now: Date): boolean => [11, 0, 1].includes(now.getMonth());
