/**
 * A word the PAPER cut across two lines: the predicate that says so, and what becomes of its hyphen.
 * Decides that two lines join with NO separator because the upper one ends on a word the layout broke (a LETTER
 * before the hyphen, a LETTER after it, and no blank at the end of the upper line); that two published paragraphs
 * split inside such a word are one (`joinCutParagraphs`); whether the hyphen of a cut word stays
 * (`resolveCutHyphens`), and in which language's table (`selectHyphenationLanguage`: the document's).
 * Not here: the wrap junction INSIDE a table cell, a different and wider rule (`tables/render/cell-text.ts#endsOnJoiningHyphen`:
 * anything ending on `-` or `_` joins, safe only because it is reached for a line whose last word did not fit the
 * cell's drawn edge); nor what a junction without a cut word writes (a space in the page flow, a `\n` in a cell
 * paragraph).
 *
 * WHY THIS IS NARROW. Read with the wider cell rule, the logical-line junction glued « Total - » to « 12,00 »: a NUMBER
 * nowhere in the document, on a page that looks perfectly normal, the gravest defect a reader can produce. The
 * letter-before-hyphen condition alone refuses the three known counter-examples: « Signature ______ » + « Date »,
 * « Chapitre 1 - » + « Introduction », « Total - » + « 12,00 ». Measured against two other readers: the 57 cut words of
 * 13 corpus documents all pass it (« sous-utilisés », « Net-Zero », « CLARENCE-ROCKLAND », « Gender-Based »,
 * « mots-clés. »). Abstained on, deliberately: a lower line starting with a DIGIT (« AG- » + « 002. » is a real cut
 * word on paper; a DIGIT before the hyphen is another case, `isCutNumberAcrossLines`). No discriminant separates it from a fabricated number, so the word stays cut rather than risk the
 * figure.
 *
 * THE HYPHEN OF A CUT WORD goes when a SECOND reading concords with the junction (`resolveCutHyphens`): the document
 * writes the whole word elsewhere, OR the cut sits on a legal hyphenation point of the language (`./hyphenation.ts`).
 * Producers cut words with a plain U+002D far more than with the soft hyphen U+00AD: one newspaper cuts 202 words
 * with U+002D and none with U+00AD.
 *
 * THE TABLE READING HAS FOUR REFUSALS, AND WRITTEN BIASES. Refused: a capital starting either piece (« TWO-WAY »,
 * « Net-Zero », « De-identification », « V-twin », « Gender-Based »); the hyphenated form written elsewhere in the
 * document (« ministry-funded » twice: the hyphen is the word's own); a language without a table (the hyphen stays);
 * and two halves that are both words of the document. Over 155 real PDFs, 175 cut words had no whole witness and two
 * halves the document writes on their own; about 165 are compounds (« above-average », « elle-même »,
 * « time-consuming », « self-addressed »), which the tables find legal and would join into words written nowhere.
 * BIAS: about ten of those are true cut words (« every-body », « else-where », « under-took ») and keep a hyphen too
 * many: ugly and visible, and a whole witness elsewhere in the document still joins them first.
 * BIAS: a NATIVE lowercase compound written ONCE and cut at its own hyphen joins wrongly: French typesetting cuts a
 * compound AT its existing hyphen by rule, so the position cannot discriminate (« ministry-funded » published as
 * « ministryfunded », one invented word).
 * Before any reading, one refusal: an address is never touched (« note-de- » + « methode.md »). A whole witness wins
 * over every other refusal (« Dis-plays » + « displays » joins).
 *
 * WRITTEN LIMIT OF THE WHOLE-WITNESS READING: a document that writes « interministerial » whole once and cuts
 * « Inter-ministerial » at a line's end, where its source keeps the hyphen, gets it joined: one invented word. The
 * author spells the word both ways; the document's other spelling decides.
 *
 * WRITTEN LIMIT, NO WORD LIST. Measured over 322 real PDFs, with word frequencies as the judge: 17 decisions stay
 * wrong, nearly all compounds: 7 joined wrongly, all prefixed (« multigigabyte », « metaanalytic », « soustendent »,
 * « selfaddressed »), and 8 that keep a hyphen too many (« Mat-teo », « McKin-ney », « con-nections », « vi-ruses »);
 * 75 of 81 compounds checked against their source come out right. A list of the language's words would decide most of
 * them; it was weighed (a frequency list under CC BY-SA, or the spelling dictionaries) and set aside. Two more limits:
 * halves that stand alone come from interleaved columns, a reading-order defect and not a hyphenation one; and nothing
 * is rejoined across two pages (6 cases in the 322). The French contracted relatives (auquel, duquel, lesquelles…) are
 * a closed family and always join.
 *
 * WHY IT LIVES IN `layout/` and not inside a cell module: the page flow needs the same decision. One decision, one
 * place.
 */

import type { IRBlock } from "doc-ir";
import { labelLanguageOf, mapBlockChildren, mapInlines, walkInlines, type LabelLanguage } from "doc-ir/internal";
import type { PageLanguage } from "doc-ir";
import { detectLanguage } from "doc-ir/language";
import { buildLegalCutTest } from "./hyphenation";

/** The upper line ends on a letter followed by a hyphen. */
const CUT_WORD_END = /\p{L}-$/u;
/** The lower line starts on a letter, never a digit: see the abstention above. */
const CUT_WORD_START = /^\p{L}/u;

/** Whether `previous` ends on a word the layout cut and `line` goes on with it (see the header for why it is narrow). */
export const isCutAcrossLines = (previous: string, line: string): boolean =>
  previous === previous.trimEnd() && CUT_WORD_END.test(previous) && CUT_WORD_START.test(line);

/**
 * A NUMBER THE PAPER CUT AT ITS OWN HYPHEN: a date or a range (« 2021-02- » + « 23 », 55-PA p7; « 2021- » + « 2022 », p10,
 * 18/12/2026). The two lines join with no separator and the hyphen STAYS: it is the number's, never a hyphenation.
 * Both sides of the hyphen are digits, glued to it: « Total - » + « 12,00 » and « AG- » + « 002. » stay apart, as the header
 * says, and no figure is fabricated (the hyphen still parts the two numbers, as the paper writes them).
 * WRITTEN LIMIT: a source that writes « 2021- 2022 » with a blank and breaks there loses that blank: the line reader drops
 * a line's last blank.
 */
const isCutNumberAcrossLines = (previous: string, line: string): boolean => /\d-$/u.test(previous) && /^\d/u.test(line);

/** Two lines of the page flow that join with nothing between them: a cut word, or a number cut at its own hyphen. */
export const joinsWithoutSpace = (previous: string, line: string): boolean =>
  isCutAcrossLines(previous, line) || isCutNumberAcrossLines(previous, line);

/** The character a page-flow join writes IN PLACE of the hyphen of a cut word, until the document is read whole
 *  (`resolveCutHyphens`). U+00AD, the soft hyphen, is what Unicode calls a hyphen at a layout break; no mark survives
 *  extraction. */
export const CUT_MARK = "\u00AD";

/** The junction of a word the paper cut: its final hyphen becomes the cut mark, resolved once the whole document is
 *  read (`resolveCutHyphens`). The mark stays this module's: the paragraphs call this, never write it. */
export const markCutWord = (text: string): string => `${text.slice(0, -1)}${CUT_MARK}`;

const WORD = /[\p{L}\p{M}]+/gu;
const LETTER_OR_MARK = /^[\p{L}\p{M}]$/u;

/** Where a run of letters (marks included) ENDS, scanning right from `from`. */
const findLetterRunEnd = (text: string, from: number): number => {
  let end = from;
  while (end < text.length) {
    const character = String.fromCodePoint(text.codePointAt(end)!);
    if (!LETTER_OR_MARK.test(character)) break;
    end += character.length;
  }
  return end;
};

/** Is the code unit at `index` the low half of a surrogate pair whose high half precedes it? */
const isLowSurrogateAfterHigh = (text: string, index: number): boolean =>
  text.charCodeAt(index) >= 0xdc00 &&
  text.charCodeAt(index) <= 0xdfff &&
  text.charCodeAt(index - 1) >= 0xd800 &&
  text.charCodeAt(index - 1) <= 0xdbff;

/** Where a run of letters (marks included) STARTS, scanning left from `from`, never before `floor`. */
const findLetterRunStart = (text: string, from: number, floor: number): number => {
  let start = from;
  while (start > floor) {
    let step = start - 1;
    if (step > floor && isLowSurrogateAfterHigh(text, step)) step--;
    if (!LETTER_OR_MARK.test(text.slice(step, start))) break;
    start = step;
  }
  return start;
};

/** Every « letters, mark, letters » of a text, left to right, matches not overlapping: a LINEAR scan around each mark.
 *  It replaces the regex `([\p{L}\p{M}]+)<mark>([\p{L}\p{M}]+)`, which tried every start of a long run of letters and
 *  backtracked from its end each time (quadratic on a long run of letters). `visit` gives the two halves
 *  and the index of the match; `true` removes the mark, anything else turns it into a hyphen. */
const replaceCutWords = (
  text: string,
  visit: (left: string, right: string, at: number, length: number) => boolean,
): string => {
  let result = "";
  let copiedUpTo = 0;
  for (let mark = text.indexOf(CUT_MARK); mark >= 0; mark = text.indexOf(CUT_MARK, mark + 1)) {
    // Each mark is judged on its own two pieces: a word cut twice (three lines) has a middle piece that is the right
    // half of the first mark and the left half of the second. A mark with no letter on a side is just a hyphen.
    const start = findLetterRunStart(text, mark, 0);
    const stop = findLetterRunEnd(text, mark + 1);
    const isJoined =
      start < mark &&
      stop > mark + 1 &&
      visit(text.slice(start, mark), text.slice(mark + 1, stop), start, stop - start);
    result += text.slice(copiedUpTo, mark) + (isJoined ? "" : "-");
    copiedUpTo = mark + 1;
  }
  return result + text.slice(copiedUpTo);
};

const CAPITAL = /^\p{Lu}/u;
/** THE FRENCH CONTRACTED RELATIVES, a CLOSED set of the grammar, always written as one word: the two-words
 *  refusal below turned « auxquelles » into « aux-quelles » in two documents, « aux » and « quelles » being words of their
 *  own. A rule of the language, exhaustive, not a dictionary. */
const FRENCH_CONTRACTED_RELATIVES = new Set([
  "auquel",
  "auxquels",
  "auxquelles",
  "duquel",
  "desquels",
  "desquelles",
  "lesquels",
  "lesquelles",
  "laquelle",
]);
/** AN ADDRESS IS NEVER TOUCHED: a scheme, a « www. », a domain followed by a slash, or a mail address, anywhere in
 *  the word run that holds the cut. */
const ADDRESS = /:\/\/|^\W*www\.|@/iu;
/** A domain followed by a slash (« fonciris.fr/donnees »): the part before the first slash ends on a dot and two letters.
 *  Anchored and split on the slash, so the check stays linear (`sonarjs/super-linear-regex`). */
const isAddress = (run: string): boolean => {
  if (ADDRESS.test(run)) return true;
  const slash = run.indexOf("/");
  return slash > 0 && /\.\p{L}{2,}$/u.test(run.slice(0, slash));
};

type ProseBlock = Extract<IRBlock, { kind: "paragraph" | "heading" }>;
const isProse = (block: IRBlock | undefined): block is ProseBlock =>
  block?.kind === "paragraph" || block?.kind === "heading";
/** Two paragraphs of one size, or two headings of one level: a heading never swallows a paragraph. */
const isSameProseKind = (a: ProseBlock, b: ProseBlock): boolean =>
  a.kind === "paragraph" ? b.kind === "paragraph" && a.size === b.size : b.kind === "heading" && a.level === b.level;
const readProseText = (block: ProseBlock): string => block.inlines.map((inline) => inline.text).join("");
const LOWERCASE_START = /^\p{Ll}/u;

type ProseInline = ProseBlock["inlines"][number];
/** Two pieces that differ by their text only (same marks, same link). */
const hasSameStyle = (a: ProseInline, b: ProseInline): boolean =>
  JSON.stringify({ ...a, text: "" }) === JSON.stringify({ ...b, text: "" });

/** Whether `lower` goes on with the word cut at the end of `upper`, pairwise on the ORIGINAL blocks: the end of a merged
 *  block is the end of the last block merged into it, so a chain is decided pair by pair. */
const continuesCutWord = (upper: IRBlock, upperText: string, lower: IRBlock, lowerText: string): boolean =>
  isProse(upper) &&
  isProse(lower) &&
  isSameProseKind(upper, lower) &&
  LOWERCASE_START.test(lowerText) &&
  isCutAcrossLines(upperText, lowerText);

/** The inlines of a chain of blocks, in ONE pass (rebuilding the growing block at each merge was quadratic on a
 *  hostile page of thousands of « a- » paragraphs). Every block but the last has its final hyphen turned
 *  into the cut mark; the two pieces meeting at a cut become one when they share a style, because `resolveCutHyphens`
 *  reads a cut word inside one piece. Texts are gathered as parts and joined once. */
const mergeChainInlines = (chain: readonly ProseBlock[]): ProseInline[] => {
  const gathered: { inline: ProseInline; parts: string[] }[] = [];
  chain.forEach((block, blockIndex) => {
    let lastInlineIndex = block.inlines.length - 1;
    if (blockIndex < chain.length - 1)
      while (lastInlineIndex >= 0 && block.inlines[lastInlineIndex]!.text === "") lastInlineIndex--;
    for (let inlineIndex = 0; inlineIndex <= lastInlineIndex; inlineIndex++) {
      const original = block.inlines[inlineIndex]!;
      const inline =
        blockIndex < chain.length - 1 && inlineIndex === lastInlineIndex
          ? { ...original, text: markCutWord(original.text) }
          : original;
      const lastGathered = gathered[gathered.length - 1];
      if (
        inlineIndex === 0 &&
        blockIndex > 0 &&
        lastGathered !== undefined &&
        hasSameStyle(lastGathered.inline, inline)
      )
        lastGathered.parts.push(inline.text);
      else gathered.push({ inline, parts: [inline.text] });
    }
  });
  return gathered.map(({ inline, parts }) => (parts.length === 1 ? inline : { ...inline, text: parts.join("") }));
};

/** A WORD CUT AT A COLUMN'S FOOT JOINS THE NEXT COLUMN'S HEAD, when the page's columns are read as a ONE-ROW table, its
 *  cells read left to right (L'Alouette p2, 14/12/2026: « l'ensei- » | « gnement »). The next cell's first block moves
 *  into the cell before, joined as above; the same narrow test decides. A table of several rows is a grid of fields, not
 *  a flow: nothing moves across its cells.
 *  ACCEPTED LIMIT (14/12/2026): a picture heading the next column (L'Alouette p2, « joi- » | photo, caption, « gnons »)
 *  stands between the two halves; nothing tells its caption from the column's text, so the word stays cut. Same for
 *  « infor- » / « Vaud » / « mait » (same page): the column's heading is read under its first line, a reading-order
 *  defect inside one cell; a heading between two paragraphs is never crossed here. */
const joinAcrossColumnCells = (block: IRBlock): IRBlock => {
  if (block.kind !== "table" || block.rows.length !== 1) return block;
  const cells = block.rows[0]!.cells.map((cell) => ({ ...cell, blocks: [...cell.blocks] }));
  let moved = false;
  for (let k = 0; k + 1 < cells.length; k++) {
    const upper = cells[k]!.blocks.at(-1);
    const lower = cells[k + 1]!.blocks[0];
    if (!isProse(upper) || !isProse(lower)) continue;
    if (!continuesCutWord(upper, readProseText(upper), lower, readProseText(lower))) continue;
    cells[k]!.blocks[cells[k]!.blocks.length - 1] = { ...upper, inlines: mergeChainInlines([upper, lower]) };
    cells[k + 1]!.blocks.shift();
    moved = true;
  }
  return moved ? { ...block, rows: [{ ...block.rows[0]!, cells }] } : block;
};

/** A WORD THE PAPER CUT NEVER ENDS A PARAGRAPH. Measured over 155 real PDFs: 393 published blocks ended on
 *  « letter- », and 300 had their continuation in the VERY NEXT block: « non- monetised », « régu- lièrement », two
 *  non-words a search cannot find.
 *  The upper block ends on a cut word (`isCutAcrossLines`) and the next one starts LOWERCASE: they become one block, joined
 *  by the cut mark, and `resolveCutHyphens` then decides the hyphen as for any line of a paragraph. A capital or a digit
 *  after the hyphen stays apart: a new sentence or a figure is as likely as a continuation.
 *  WRITTEN LIMITS: the other 79 blocks find their continuation two to seven blocks further, in a newsletter whose columns
 *  are interleaved: that is reading order, not hyphenation, and nothing moves here. Of the 300 adjacent
 *  ones, 12 are themselves such a wrong neighbour (« Bank- » + « pearances »): the join makes one non-word of two.
 *  Across pages nothing joins (6 cases). */
export const joinCutParagraphs = (blocks: readonly IRBlock[]): IRBlock[] => {
  const mapped = blocks.map((raw) => joinAcrossColumnCells(mapBlockChildren(raw, joinCutParagraphs)));
  const blockTexts = mapped.map((block) => (isProse(block) ? readProseText(block) : ""));
  const joined: IRBlock[] = [];
  for (let i = 0; i < mapped.length;) {
    const firstBlock = mapped[i]!;
    if (!isProse(firstBlock)) {
      joined.push(firstBlock);
      i += 1;
      continue;
    }
    const chain: ProseBlock[] = [firstBlock];
    for (let j = i + 1; j < mapped.length; j++) {
      const nextBlock = mapped[j];
      if (!isProse(nextBlock) || !continuesCutWord(mapped[j - 1]!, blockTexts[j - 1]!, nextBlock, blockTexts[j]!))
        break;
      chain.push(nextBlock);
    }
    joined.push(chain.length > 1 ? { ...firstBlock, inlines: mergeChainInlines(chain) } : firstBlock);
    i += chain.length;
  }
  return joined;
};

/** THE LANGUAGE WHOSE TABLE JUDGES THE CUT WORDS: THE DOCUMENT'S, NOT THE PAGE'S. The page's language is the
 *  reader's interface, not the text's: measured over 322 real PDFs, 137 cut words changed with it, and a French
 *  document on an English page kept 123 hyphens wrongly against 36 on a French page. The detector is local and
 *  deterministic (`doc-ir/language`). A language without a table gets NONE: the hyphen stays unless the document
 *  writes the whole word, ugly and visible rather than a wrong table deciding. A document too short or too mixed to
 *  tell keeps the page's language, a BCP 47 tag folded to the tables this library carries (`labelLanguageOf`:
 *  French for `fr`, English for any other tag). */
export const selectHyphenationLanguage = (
  pages: readonly IRBlock[][],
  pageLanguage: PageLanguage | undefined,
): LabelLanguage | undefined => {
  const detected = detectLanguage({ blocks: pages.flat() });
  if (detected === undefined) return pageLanguage === undefined ? undefined : labelLanguageOf(pageLanguage);
  return detected === "fr" || detected === "en" ? detected : undefined;
};

/** The document's two vocabularies, lower-cased: the words it writes (a word whose edge touches a cut mark left out,
 *  since it is half of a marked word), and the hyphenated pairs it writes mid-line (a junction that reads as one of
 *  them keeps its hyphen: the hyphen is the word's own). */
const collectVocabularies = (pages: readonly IRBlock[][]): { words: Set<string>; hyphenated: Set<string> } => {
  const words = new Set<string>();
  const hyphenated = new Set<string>();
  for (const page of pages)
    walkInlines(page, (inline) => {
      const { text } = inline;
      // One walk of the word runs serves both vocabularies; a dedicated `A+-A+` regex would be super-linear again.
      let previousEnd = -2;
      let previousWord = "";
      for (const match of text.matchAll(WORD)) {
        if (match.index === previousEnd + 1 && text[previousEnd] === "-")
          hyphenated.add(`${previousWord}-${match[0]}`.toLowerCase());
        previousEnd = match.index + match[0].length;
        previousWord = match[0];
        if (text[match.index - 1] === CUT_MARK || text[previousEnd] === CUT_MARK) continue;
        words.add(match[0].toLowerCase());
      }
    });
  return { words, hyphenated };
};

/** EVERY CUT MARK OF A DOCUMENT, RESOLVED: the hyphen goes when the document writes the joined word elsewhere (any
 *  case), or when the cut is a legal hyphenation point of the page's language and nothing refuses it (see the header);
 *  else it comes back. The vocabularies are read from every inline of every page, marked words left out. */
export const resolveCutHyphens = (pages: readonly IRBlock[][], language?: LabelLanguage): IRBlock[][] => {
  const { words, hyphenated } = collectVocabularies(pages);
  const isLegalCut = language === undefined ? undefined : buildLegalCutTest(language);
  const shouldJoin = (left: string, right: string): boolean => {
    if (words.has(`${left}${right}`.toLowerCase())) return true;
    if (language === "fr" && FRENCH_CONTRACTED_RELATIVES.has(`${left}${right}`.toLowerCase())) return true;
    if (hyphenated.has(`${left}-${right}`.toLowerCase())) return false;
    // Both halves are words of the document: a compound cut at its own hyphen (see the header).
    if (words.has(left.toLowerCase()) && words.has(right.toLowerCase())) return false;
    if (CAPITAL.test(left) || CAPITAL.test(right)) return false;
    return isLegalCut !== undefined && isLegalCut(left, right);
  };
  // One refusal before any reading: the word run holding the cut is an address, never touched.
  const isInAddress = (text: string, at: number, length: number): boolean => {
    const start = text.lastIndexOf(" ", at) + 1;
    const stop = text.indexOf(" ", at + length);
    return isAddress(text.slice(start, stop < 0 ? text.length : stop));
  };
  const resolveText = (text: string): string =>
    text.includes(CUT_MARK)
      ? replaceCutWords(text, (left, right, at, length) => !isInAddress(text, at, length) && shouldJoin(left, right))
      : text;
  return pages.map((page) =>
    mapInlines([...page], (inlines) =>
      inlines.map((inline) =>
        inline.text.includes(CUT_MARK) ? { ...inline, text: resolveText(inline.text) } : inline,
      ),
    ),
  );
};
