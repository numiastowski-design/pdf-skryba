/**
 * Proves where a glued page word should be split again, from the PDF's own reading, and hands the spaces back to the
 * caller as edits. The caller applies them and re-checks the page with `isGluedRepairNoWorse`.
 *
 * THE RULE. A page token is split only when its letters, as the conservation check normalises them, are exactly the
 * concatenation of the two or more consecutive source words the word reading proved. A space goes at each boundary the
 * source gives, and nothing else changes. Anything less certain is left alone and stays counted as glued.
 *
 * WHERE PUNCTUATION GOES. Between the last letter of one source word and the first of the next, the page may carry
 * non-letters (« IV.1.1)Vrsta »). They are split as the source words carry them: the first word's trailing characters,
 * then the next word's leading ones. When the page's characters there are not exactly those, the token is left alone
 * rather than guessed.
 *
 * Offsets are indices in the text the caller published, block by block, so the decision holds for any markup.
 *
 * The page text is the client's: it stays in memory only, like the verdict it reads.
 */

import { conservationKey, type ConservationVerdict, type PageEdit, type PublishedPage, type Respacing } from "doc-ir";

/** One code point of a published block: its text, its letters as the check normalises them, and where it ends in
 *  that block's text. */
interface CodePoint {
  readonly text: string;
  readonly key: string;
  readonly end: number;
}

/** One code point (the `u` flag makes `[\s\S]` match a whole surrogate pair), so that `end` is a UTF-16 index usable
 *  with `slice`. */
const CODE_POINT = /[\s\S]/gu;

const splitCodePoints = (text: string): CodePoint[] =>
  [...text.matchAll(CODE_POINT)].map((match) => ({
    text: match[0],
    key: conservationKey(match[0]),
    end: match.index + match[0].length,
  }));

/** The block's words as the check splits them: runs of non-space code points holding at least one letter. The same
 *  split as doc-ir's `wordKeysOf`, kept by code point so that offsets can be located. */
const splitWords = (codePoints: readonly CodePoint[]): CodePoint[][] => {
  const words: CodePoint[][] = [];
  let current: CodePoint[] = [];
  const closeWord = (): void => {
    if (conservationKey(current.map((codePoint) => codePoint.text).join("")).length > 0) words.push(current);
    current = [];
  };
  for (const codePoint of codePoints) {
    if (/^\s+$/u.test(codePoint.text)) closeWord();
    else current.push(codePoint);
  }
  closeWord();
  return words;
};

/** The leading or trailing characters of a source word that carry no letter. */
const readNonLetterEdge = (word: string, side: "lead" | "trail"): string => {
  const characters = [...word];
  const ordered = side === "lead" ? characters : [...characters].reverse();
  const edge: string[] = [];
  for (const character of ordered) {
    if (conservationKey(character).length > 0) break;
    edge.push(character);
  }
  return (side === "lead" ? edge : [...edge].reverse()).join("");
};

/** A renderer may put a zero-width space before a superscript glued to a word. It carries nothing the source says:
 *  it is passed over between the words, and the space goes before it. */
const removeZeroWidthSpaces = (text: string): string => text.replaceAll("\u200B", "");

/** The page token a respacing points at, or `undefined` when the respacing is not one glued page word made of two or
 *  more source words. */
const findGluedToken = (blocks: readonly string[], respacing: Respacing): CodePoint[] | undefined => {
  const pageWord = respacing.pageWords[0];
  if (
    respacing.kind !== "glued" ||
    respacing.pageWords.length !== 1 ||
    pageWord === undefined ||
    respacing.sourceWords.length < 2
  )
    return undefined;
  const text = blocks[pageWord.block];
  if (text === undefined) return undefined;
  return splitWords(splitCodePoints(text))[pageWord.word];
};

/** How many of the non-letter code points between two source words belong to the first word, or `undefined` when they
 *  are not exactly the first word's trailing characters followed by the next word's leading ones. */
const countTrailingCodePoints = (between: readonly CodePoint[], trail: string, lead: string): number | undefined => {
  if (removeZeroWidthSpaces(between.map((codePoint) => codePoint.text).join("")) !== trail + lead) return undefined;
  let taken = "";
  let takenCount = 0;
  while (taken.length < trail.length && takenCount < between.length) {
    taken += removeZeroWidthSpaces(between[takenCount++]!.text);
  }
  return taken === trail ? takenCount : undefined;
};

/** Where in its block one glued token takes its spaces (character indices), or `undefined` to leave it alone. */
const findSpaceInsertions = (blocks: readonly string[], respacing: Respacing): number[] | undefined => {
  const token = findGluedToken(blocks, respacing);
  if (token === undefined) return undefined;
  const sourceKeys = respacing.sourceWords.map(conservationKey);
  // A source word with no letter marks no boundary of its own: first, its boundary would fall before the token's first
  // code point (no character to put a space after); between two words, it would double the space of its neighbour's.
  if (sourceKeys.some((key) => key.length === 0)) return undefined;
  const tokenKey = conservationKey(token.map((codePoint) => codePoint.text).join(""));
  // Code point by code point, the letters must add up to the token's own (NFKC can join across characters), and the
  // token must be exactly the source words.
  if (token.map((codePoint) => codePoint.key).join("") !== tokenKey || sourceKeys.join("") !== tokenKey)
    return undefined;

  const offsets: number[] = [];
  let position = 0;
  let letterCount = 0;
  for (let sourceIndex = 0; sourceIndex < sourceKeys.length - 1; sourceIndex++) {
    const boundary = letterCount + sourceKeys[sourceIndex]!.length;
    // The code point carrying the first word's last letter must end exactly at the boundary.
    while (position < token.length && letterCount + token[position]!.key.length <= boundary && letterCount < boundary)
      letterCount += token[position++]!.key.length;
    if (letterCount !== boundary) return undefined;
    // The non-letters up to the next word's first letter, split as the source says.
    let nextLetter = position;
    while (nextLetter < token.length && token[nextLetter]!.key.length === 0) nextLetter++;
    const takenCount = countTrailingCodePoints(
      token.slice(position, nextLetter),
      readNonLetterEdge(respacing.sourceWords[sourceIndex]!, "trail"),
      readNonLetterEdge(respacing.sourceWords[sourceIndex + 1]!, "lead"),
    );
    if (takenCount === undefined) return undefined;
    offsets.push(token[position + takenCount - 1]!.end);
    position += takenCount;
  }
  return offsets;
};

/** The spaces this check proves, as edits for the caller to apply to its own page; `repaired` counts the glued tokens
 *  that got all of theirs. It writes nothing: composing a page is the caller's job. */
export function gluedWordEdits(
  page: PublishedPage,
  respacings: readonly Respacing[],
): { edits: PageEdit[]; repaired: number } {
  const glued = respacings.filter((respacing) => respacing.kind === "glued");
  if (glued.length === 0) return { edits: [], repaired: 0 };
  const takenOffsets = new Set<string>();
  const edits: PageEdit[] = [];
  let repaired = 0;
  for (const respacing of glued) {
    const block = respacing.pageWords[0]?.block;
    const offsets = findSpaceInsertions(page.blocks, respacing);
    if (
      offsets === undefined ||
      block === undefined ||
      offsets.some((offset) => takenOffsets.has(`${block}:${offset}`))
    )
      continue;
    for (const atChar of offsets) {
      takenOffsets.add(`${block}:${atChar}`);
      edits.push({ kind: "insert-space", block, atChar });
    }
    repaired += 1;
  }
  return { edits, repaired };
}

/** How many respacings of the verdict are splits: a source word published as several page words. */
const countSplitWords = (verdict: ConservationVerdict): number =>
  verdict.respacings.filter((respacing) => respacing.kind === "split").length;

/** Whether the re-checked page is no worse than the original in any way. The caller applies the edits and re-checks,
 *  because it writes the page; the rule for keeping or undoing a repair stays here, so that no caller keeps a page
 *  that lost a letter. A repair is kept whole or not at all. */
export const isGluedRepairNoWorse = (
  before: ConservationVerdict,
  after: ConservationVerdict,
  repaired: number,
): boolean =>
  after.lostLetters <= before.lostLetters &&
  (after.decision !== "lost" || before.decision === "lost") &&
  after.decision !== "abstain" &&
  after.gluedWords <= before.gluedWords - repaired &&
  after.unmatchedPageWords <= before.unmatchedPageWords &&
  countSplitWords(after) <= countSplitWords(before);
