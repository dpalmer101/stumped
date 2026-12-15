import type { Answer, Question } from "./types";

// Letters that don't split into base letter + accent under NFD.
const SPECIAL: Record<string, string> = {
  ø: "o",
  æ: "ae",
  œ: "oe",
  ß: "ss",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

export function words(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[øæœßłđðþı]/g, (c) => SPECIAL[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    // Dots and apostrophes join letters ("M.S." -> "ms", "Lord's" -> "lords").
    .replace(/[.'’‘`´ʼ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const parts = cleaned ? cleaned.split(" ") : [];
  if (parts[0] === "the" && parts.length > 1) parts.shift();
  return parts;
}

/**
 * Matching key: spaces are dropped so "MS Dhoni", "M.S. Dhoni" and "M S Dhoni" agree.
 */
export function normalise(text: string): string {
  return words(text).join("");
}

/** Optimal string alignment distance (Levenshtein plus adjacent transpositions). */
export function editDistance(a: string, b: string): number {
  // Only three rows are ever needed; a full grid made loading the bank several times slower.
  let before: number[] = [];
  let above = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let left = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min((above[j] as number) + 1, left + 1, (above[j - 1] as number) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, (before[j - 2] as number) + 1);
      }
      row.push(v);
      left = v;
    }
    before = above;
    above = row;
  }
  return above[b.length] as number;
}

function typoAllowance(key: string): number {
  if (key.length >= 9) return 2;
  if (key.length >= 5) return 1;
  return 0;
}

export function answerKeys(answer: Answer): string[] {
  return [answer.name, ...(answer.aliases ?? []), ...(answer.misspellings ?? [])]
    .map(normalise)
    .filter(Boolean);
}

// Words players leave out: "Lancashire County Cricket Club" -> "lancashire".
const GENERIC = new Set([
  "cricket",
  "ground",
  "stadium",
  "club",
  "county",
  "national",
  "team",
  "international",
  "association",
  "trophy",
  "of",
  "and",
]);
const MINOR = new Set(["of", "and", "the", "de", "da"]);

/** Doubled letters are the commonest misspelling ("Traford", "Bopara"), so compare without them too. */
const undouble = (key: string) => key.replace(/(.)\1+/g, "$1");

function shortForm(name: string): string | null {
  const parts = words(name);
  const kept = parts.filter((w) => !GENERIC.has(w));
  if (!kept.length || kept.length === parts.length) return null;
  const key = kept.join("");
  return key.length >= 4 ? key : null;
}

function acronym(name: string, answerType: Question["answerType"]): string | null {
  const parts = words(name).filter((w) => !MINOR.has(w));
  if (parts.length < 2) return null;
  const key = parts.map((w) => w[0]).join("");
  // Two letters is enough for team names fans really use ("MI", "KKR" is three).
  return key.length >= 3 || answerType === "team" ? key : null;
}

export const surnameOf = (name: string): string | null => {
  const parts = words(name);
  return parts.length > 1 ? (parts.at(-1) ?? null) : null;
};

/** Short form, acronym and (players only) surname, whether or not the question can accept them. */
export const derivedForms = (answer: Answer, type: Question["answerType"]): string[] => [
  ...new Set(
    [
      shortForm(answer.name),
      acronym(answer.name, type),
      type === "player" ? surnameOf(answer.name) : null,
    ].filter((f): f is string => !!f),
  ),
];

/**
 * Extra forms worked out from the name: short form without generic words, acronym and, for
 * players, surname. Each is accepted only if no other answer in the question produces it too,
 * and a surname only if no decoy shares it ("Curran" could be Sam or Tom).
 */
export function generatedForms(question: Matchable): Map<string, Answer> {
  const exact = new Set(question.answers.flatMap(answerKeys));
  const decoySurnames = new Set(
    (question.decoys ?? [])
      .filter((d) => !exact.has(normalise(d)))
      .flatMap((d) => surnameOf(d) ?? []),
  );
  const counts = new Map<string, number>();
  const owner = new Map<string, Answer>();
  for (const answer of question.answers) {
    const own = answerKeys(answer);
    const surname = question.answerType === "player" ? surnameOf(answer.name) : null;
    const forms = derivedForms(answer, question.answerType).filter(
      (f) => !own.includes(f) && !(f === surname && decoySurnames.has(f)),
    );
    for (const f of forms) {
      counts.set(f, (counts.get(f) ?? 0) + 1);
      owner.set(f, answer);
    }
  }
  const out = new Map<string, Answer>();
  for (const [form, answer] of owner) {
    if (counts.get(form) === 1 && !exact.has(form)) out.set(form, answer);
  }
  return out;
}

export type Matcher = (guess: string) => Answer | null;
type Matchable = Pick<Question, "answerType" | "answers"> & { decoys?: string[] };

/**
 * A short word swapped for another ("mid-on" for "mid-off", "leg" for "off") is a different
 * answer, not a typo, even when the whole name is long enough to allow two slips.
 */
function changesShortWord(guess: string[], candidate: string[]): boolean {
  if (guess.length !== candidate.length) return false;
  return guess.some((g, i) => {
    const c = candidate[i] ?? "";
    return Math.min(g.length, c.length) <= 3 && editDistance(g, c) > 1;
  });
}

export function createMatcher(question: Matchable): Matcher {
  const exact = new Map<string, Answer>();
  for (const answer of question.answers) {
    for (const key of answerKeys(answer)) exact.set(key, answer);
  }
  const generated = generatedForms(question);
  // Typos are measured against full names, aliases, misspellings and short forms, not acronyms.
  const fuzzyTargets: { key: string; parts: string[]; answer: Answer }[] = [
    ...question.answers.flatMap((answer) =>
      [answer.name, ...(answer.aliases ?? []), ...(answer.misspellings ?? [])].map((text) => ({
        key: normalise(text),
        parts: words(text),
        answer,
      })),
    ),
    ...[...generated]
      .filter(([f]) => f.length >= 5)
      .map(([key, answer]) => ({ key, parts: [key], answer })),
  ].filter((t) => t.key);

  const decoys = [...new Set((question.decoys ?? []).map(normalise))].filter(
    (k) => k && !exact.has(k) && !generated.has(k),
  );
  const closeness = (a: string, b: string) =>
    Math.min(editDistance(a, b), editDistance(undouble(a), undouble(b)));

  return (guess: string) => {
    const key = normalise(guess);
    if (!key) return null;
    const hit = exact.get(key) ?? generated.get(key);
    if (hit) return hit;

    const allowance = typoAllowance(key);
    if (allowance === 0) return null;
    const near = new Map<Answer, number>();
    const guessParts = words(guess);
    for (const { key: candidate, parts, answer } of fuzzyTargets) {
      if (Math.abs(candidate.length - key.length) > allowance + 2) continue;
      if (changesShortWord(guessParts, parts)) continue;
      const limit = Math.min(allowance, typoAllowance(candidate));
      const distance = closeness(key, candidate);
      if (distance <= limit) near.set(answer, Math.min(distance, near.get(answer) ?? distance));
    }
    const only = near.size === 1 ? [...near][0] : undefined;
    if (!only) return null;
    const [answer, distance] = only;
    // A guess as close to another real name as to the answer is most likely that other name
    // ("Mohammad Asif" for "Mohammad Amir"), not a typo.
    if (decoys.some((d) => closeness(key, d) <= distance)) return null;
    return answer;
  };
}

/** The Wikipedia article an answer is about, or was found on. */
export const entity = (a: Answer) => a.verified?.wiki ?? a.wiki ?? a.name;
// Coaches, umpires and commentators ("other") are people, so they and players decoy each other.
const decoyKind = (type: Question["answerType"]) => (type === "other" ? "player" : type);

/** The key with up to `depth` letters deleted, every way: keys within that many slips share one. */
function deletions(key: string, depth: number): string[] {
  let level = [key];
  const out = new Set(level);
  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const k of level)
      for (let i = 0; i < k.length; i++) {
        const v = k.slice(0, i) + k.slice(i + 1);
        if (!out.has(v)) {
          out.add(v);
          next.push(v);
        }
      }
    level = next;
  }
  return [...out];
}

/**
 * Finds, for a question, the names of the same kind of answer elsewhere in the bank that its typo
 * tolerance would take for one of its answers though they're something else (a different
 * Wikipedia article): "Yorkshire" for "Berkshire", "Women's T20 World Cup" for "Men's T20 World
 * Cup". The game refuses guesses as close to one of these as to the answer.
 */
export function decoyFinder(bank: Matchable[]): (question: Matchable) => string[] {
  const forms = bank.flatMap((q) =>
    q.answers.flatMap((other) =>
      [other.name, ...(other.aliases ?? [])].map((form) => ({
        form,
        key: normalise(form),
        other,
        type: decoyKind(q.answerType),
      })),
    ),
  );
  // Only names sharing a deletion variant with an answer can be within its typo allowance, so
  // this index saves trying every name in the bank on every question. Two slips need nine
  // letters on both sides; one needs five.
  const index = new Map<string, number[]>();
  const variants = (key: string, type: string) =>
    [key, undouble(key)].flatMap((k) => [
      ...(key.length >= 5 ? deletions(k, 1).map((v) => `${type}:1:${v}`) : []),
      ...(key.length >= 9 ? deletions(k, 2).map((v) => `${type}:2:${v}`) : []),
    ]);
  forms.forEach(({ key, type }, n) => {
    for (const v of new Set(variants(key, type))) {
      const list = index.get(v);
      if (list) list.push(n);
      else index.set(v, [n]);
    }
  });
  return (question) => {
    const generated = generatedForms(question);
    const own = new Set([...question.answers.flatMap(answerKeys), ...generated.keys()]);
    const candidates = new Set<number>();
    for (const t of own)
      for (const v of variants(t, decoyKind(question.answerType)))
        for (const n of index.get(v) ?? []) candidates.add(n);
    const match = createMatcher({ answerType: question.answerType, answers: question.answers });
    const out = new Map<string, string>();
    for (const n of candidates) {
      const { form, key, other } = forms[n] as (typeof forms)[number];
      if (own.has(key) || out.has(key)) continue;
      const answer = match(form);
      if (!answer || entity(answer) === entity(other)) continue;
      // The same thing under another spelling, e.g. with no article recorded in one question.
      const otherKeys = answerKeys(other);
      if (answerKeys(answer).some((k) => otherKeys.includes(k))) continue;
      out.set(key, form);
    }
    return [...out.values()].sort();
  };
}
