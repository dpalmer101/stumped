/** Flags question prompts that are long or full of caveats, for the Simplify step (docs/CONTENT.md). */

export const MAX_WORDS = 20;

const CAVEAT =
  /\b(except|excluding|other than|aside|not counting|including|apart from|whether|either)\b/i;

export function promptIssues(prompt: string): string[] {
  const issues: string[] = [];
  const words = prompt.split(/\s+/).filter(Boolean).length;
  if (words > MAX_WORDS) issues.push(`${words} words (aim for ${MAX_WORDS} or fewer)`);
  // A bracketed period like "(1988–2026)" is the house style for a bound.
  const brackets = prompt.match(/\(([^)]*)\)/g) ?? [];
  if (brackets.some((b) => !/^\((up to |to |before )?[\d–\-, ]+\)$/.test(b)))
    issues.push("a caveat in brackets");
  // "40 or more" is a threshold, not a choice.
  const ors = prompt.match(/\bor\b(?! (more|fewer|less|over)\b)/gi)?.length ?? 0;
  if (ors >= 2) issues.push(`${ors} "or"s`);
  const commas = prompt.match(/,/g)?.length ?? 0;
  if (commas >= 3) issues.push(`a list of ${commas + 1} items`);
  const caveat = prompt.match(CAVEAT);
  if (caveat) issues.push(`a caveat ("${caveat[0]}")`);
  return issues;
}
