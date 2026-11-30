/** Seasonal home screens, by the player's local date. Looks only: never questions or scoring. */
export type SeasonDay = "christmas-eve" | "christmas" | "boxing-day" | "newyear-eve" | "newyear";
export type Season = "christmas" | "newyear";

export const SEASON_DAYS: readonly SeasonDay[] = [
  "christmas-eve",
  "christmas",
  "boxing-day",
  "newyear-eve",
  "newyear",
];

/**
 * A UK player, as far as the browser says: a language set to the UK (en-GB, cy-GB…) or the UK's
 * time zone. Either alone misses people: plenty of UK browsers are set to US English.
 */
export function isUk(languages: readonly string[], timeZone: string | undefined): boolean {
  if (timeZone === "Europe/London") return true;
  return languages.some((tag) => {
    try {
      return new Intl.Locale(tag).region === "GB";
    } catch {
      return false;
    }
  });
}

/** Christmas is UK only; New Year is everywhere. */
export function seasonDayOn(now: Date, uk: boolean): SeasonDay | null {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if (uk && m === 12 && d === 24) return "christmas-eve";
  if (uk && m === 12 && d === 25) return "christmas";
  if (uk && m === 12 && d === 26) return "boxing-day";
  if (m === 12 && d === 31) return "newyear-eve";
  if (m === 1 && d === 1) return "newyear";
  return null;
}

export const seasonOf = (day: SeasonDay): Season =>
  day === "newyear-eve" || day === "newyear" ? "newyear" : "christmas";

/**
 * `?theme=` for testing: a season day shows it whatever the date, `none` shows none. Anything else
 * (or no param) is undefined, leaving it to the date.
 */
export function parseSeasonOverride(param: string | null): SeasonDay | null | undefined {
  if (param === "none") return null;
  return SEASON_DAYS.find((s) => s === param);
}

export function seasonDay(now: Date, uk: boolean, override?: SeasonDay | null): SeasonDay | null {
  return override === undefined ? seasonDayOn(now, uk) : override;
}

/**
 * The home screen banner. The year is the one ending or starting: when forced by `?theme=`, the
 * New Year nearest the date (from July, the coming one).
 */
export function seasonBanner(day: SeasonDay, now: Date): string {
  const year = now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0);
  switch (day) {
    case "christmas-eve":
      return "Christmas Eve · Mince pie by the stumps";
    case "christmas":
      return "Happy Christmas from the pavilion";
    case "boxing-day":
      return "Boxing Day · Turkey sandwiches at tea";
    case "newyear-eve":
      return `Last over of ${year - 1} · See it out in style`;
    case "newyear":
      return `Happy New Year · First over of ${year}`;
  }
}
