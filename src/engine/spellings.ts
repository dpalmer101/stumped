import {
  answerKeys,
  createMatcher,
  derivedForms,
  entity,
  normalise,
  surnameOf,
  words,
} from "./match";
import type { Answer, Question } from "./types";

/** Other names and wrong spellings of one player, team or ground, wherever it's an answer. */
export interface Spellings {
  aliases?: string[];
  misspellings?: string[];
}
/** By Wikipedia article title. */
export type SharedSpellings = Record<string, Spellings>;

/** "Mark Wood (cricketer)" is about "Mark Wood". */
const subject = (title: string) => title.replace(/ \([^)]*\)$/, "");

/**
 * The entry with its title as another name, unless the title needed brackets: "The Oval
 * (Llandudno)" isn't what people mean by "The Oval".
 */
const withTitle = (title: string, entry: Spellings) => ({
  ...entry,
  aliases: [...(subject(title) === title ? [title] : []), ...(entry.aliases ?? [])],
});

/**
 * The shared entry for an answer, with the article's title as another name. An answer with no
 * article of its own is verified against a page that names it (a league, a list of grounds), so
 * the entry only applies if it knows the answer's name.
 */
export function sharedFor(answer: Answer, shared: SharedSpellings): Spellings | undefined {
  const title = entity(answer);
  const entry = Object.hasOwn(shared, title) ? shared[title] : undefined;
  if (!entry) return undefined;
  const name = normalise(answer.name);
  const full = withTitle(title, entry);
  const known = [subject(title), ...full.aliases].some((a) => normalise(a) === name);
  return known ? full : undefined;
}

const nameIndexes = new WeakMap<SharedSpellings, Map<string, Spellings[]>>();

/** Entries by each name they know, for answers whose article doesn't lead to theirs. */
function entriesNamed(name: string, shared: SharedSpellings): Spellings[] {
  let index = nameIndexes.get(shared);
  if (!index) {
    index = new Map();
    for (const [title, entry] of Object.entries(shared)) {
      const full = withTitle(title, entry);
      for (const key of new Set([subject(title), ...full.aliases].map(normalise)))
        index.set(key, [...(index.get(key) ?? []), full]);
    }
    nameIndexes.set(shared, index);
  }
  return index.get(normalise(name)) ?? [];
}

/**
 * The question with each answer's shared spellings added to its own. A shared form is left out
 * where it could mean something else in this question: another answer, or a decoy written on it. The question's
 * own spellings always stand, so an author can still give such a form to one answer.
 */
export function withShared<T extends Question>(question: T, shared: SharedSpellings): T {
  const { answers } = question;
  if (question.ownSpellings) return question;
  const articles = new Map<string, number>();
  for (const a of answers) articles.set(entity(a), (articles.get(entity(a)) ?? 0) + 1);
  const entries = answers.map((a) =>
    articles.get(entity(a)) === 1 ? sharedFor(a, shared) : undefined,
  );
  if (!entries.some(Boolean)) return question;

  // Every answer that could claim each form.
  const claims = new Map<string, Set<Answer>>();
  const claim = (key: string, a: Answer) => {
    const list = claims.get(key);
    if (list) list.add(a);
    else claims.set(key, new Set([a]));
  };
  // Answers by each word of their names, so "Lahore" isn't given to one of two Lahore grounds.
  const byWord = new Map<string, Set<Answer>>();
  answers.forEach((a, i) => {
    for (const key of [...answerKeys(a), ...derivedForms(a, question.answerType)]) claim(key, a);
    // One verified on a list page gets no shared spellings, but they could still mean it.
    const meant = entries[i] ? [entries[i]] : entriesNamed(a.name, shared);
    const aliases = meant.flatMap((e) => e?.aliases ?? []);
    for (const form of [...aliases, ...meant.flatMap((e) => e?.misspellings ?? [])])
      claim(normalise(form), a);
    for (const form of [a.name, ...(a.aliases ?? []), ...aliases])
      for (const w of words(form)) byWord.set(w, (byWord.get(w) ?? new Set()).add(a));
  });
  const decoys = (question.decoys ?? []).map((d) => ({ key: normalise(d), words: words(d) }));

  const people = question.answerType === "player" || question.answerType === "other";
  const usable = (form: string, answer: Answer): boolean => {
    const key = normalise(form);
    // Too many people share a surname. Matching accepts a player's by itself when it's safe, and a
    // question about other people lists the ones it wants.
    if (people && key === surnameOf(answer.name)) return false;
    if ((claims.get(key)?.size ?? 0) > 1) return false;
    const parts = words(form);
    const [first, ...rest] = parts.map((w) => byWord.get(w) ?? new Set<Answer>());
    for (const other of first ?? [])
      if (other !== answer && rest.every((s) => s.has(other))) return false;
    return !decoys.some((d) => d.key === key || parts.every((w) => d.words.includes(w)));
  };

  const match = createMatcher(question);
  // A wrong spelling that's already close to another answer is more likely a slip for that one.
  const usableSlip = (form: string, answer: Answer) => {
    if (!usable(form, answer)) return false;
    const taken = match(form);
    return !taken || taken === answer;
  };

  return {
    ...question,
    answers: answers.map((a, i) => {
      const entry = entries[i];
      if (!entry) return a;
      const seen = new Set(answerKeys(a));
      const add = (forms: string[] = [], ok = usable) =>
        forms.filter((f) => {
          const key = normalise(f);
          if (seen.has(key) || !ok(f, a)) return false;
          seen.add(key);
          return true;
        });
      const aliases = [...(a.aliases ?? []), ...add(entry.aliases)];
      const misspellings = [...(a.misspellings ?? []), ...add(entry.misspellings, usableSlip)];
      return {
        ...a,
        ...(aliases.length ? { aliases } : {}),
        ...(misspellings.length ? { misspellings } : {}),
      };
    }),
  };
}

/** Problems with the shared file itself, and spellings a question repeats from it for nothing. */
export function sharedProblems(questions: Question[], shared: SharedSpellings): string[] {
  const problems: string[] = [];
  const used = new Set<string>();
  for (const q of questions) {
    const repeats = q.answers.map((a) => {
      const entry = sharedFor(a, shared);
      if (!entry) return [];
      used.add(entity(a));
      const known = new Set(
        [...(entry.aliases ?? []), ...(entry.misspellings ?? [])].map(normalise),
      );
      return [...(a.aliases ?? []), ...(a.misspellings ?? [])].filter((f) =>
        known.has(normalise(f)),
      );
    });
    if (!repeats.some((forms) => forms.length)) continue;
    const comesBack = (drop: string[][]) => {
      const answers = q.answers.map((a, i) => {
        const kept = (list?: string[]) => list?.filter((f) => !drop[i]?.includes(f));
        return { ...a, aliases: kept(a.aliases), misspellings: kept(a.misspellings) };
      });
      const merged = withShared({ ...q, answers }, shared).answers.map(answerKeys);
      return (i: number, form: string) => !!merged[i]?.includes(normalise(form));
    };
    // Merging is slow, so drop every repeat at once, then check only those that came back.
    const likely = comesBack(repeats);
    repeats.forEach((forms, i) => {
      for (const form of forms) {
        const alone = repeats.map((_, j) => (j === i ? [form] : []));
        if (likely(i, form) && comesBack(alone)(i, form))
          problems.push(
            `${q.id}: "${q.answers[i]?.name}" doesn't need "${form}": spellings.json has it`,
          );
      }
    });
  }
  for (const [title, entry] of Object.entries(shared)) {
    if (!used.has(title)) problems.push(`spellings.json: no answer uses "${title}"`);
    const seen = new Set([normalise(subject(title))]);
    for (const form of [...(entry.aliases ?? []), ...(entry.misspellings ?? [])]) {
      const key = normalise(form);
      if (!key || seen.has(key)) problems.push(`spellings.json: "${title}" repeats "${form}"`);
      seen.add(key);
    }
  }
  return problems;
}
