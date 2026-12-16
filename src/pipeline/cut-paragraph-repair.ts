/**
 * Proves where two adjacent paragraphs of a published page should be one: the render cut a sentence between them.
 * The edits go back to the caller, who applies them and re-checks the page with `isParagraphJoinNoWorse`.
 *
 * THE RULE. Two units of the page, adjacent and both joinable, become one only when two independent readings agree:
 *  - the shape of the published text: the first does not end a sentence and the second starts with a word all in
 *    lower case. A second unit that opens on a list marker (« a. », « iv) », « – ») or on a token of one letter is
 *    never a continuation;
 *  - the PDF itself: the last three words of the first and the first three of the second are six source words in a
 *    row in the content stream reading, and the two edge words are set at the same font size. The link from page word
 *    to source word is the conservation check's own, so nothing is read twice.
 * Anything else stays as it is. A paragraph cut in two is still all there and searchable; two paragraphs joined by
 * mistake make a sentence that never existed.
 *
 * WHY THE CALLER DECIDES WHAT IS JOINABLE. Measured inside table cells, where each line is a paragraph, the same rule
 * gave 65 joins on 39 French and English PDFs, one of them wrong: two items of a list whose bullet is drawn, not in
 * the text layer, so the second opens on a lower-case word the PDF reads right after the first. A cell packs items
 * without markers far more often than prose does. The paragraphs of one list item, and two cells side by side, stay
 * apart for the same reason.
 *
 * WHY A TOKEN OF ONE LETTER STOPS THE JOIN. A bullet drawn with a symbol font reads as « x » in the text layer, a
 * lower-case word the PDF reads right after the line before; the list marker reader does not catch it. Refusing a
 * one-letter opening cost none of the right joins measured. The accepted limit: a real continuation opening on « il »,
 * « y », « à » or « a » is refused too.
 * Tried and set aside: reading the font of the opening glyph to recognise a drawn bullet. It needs the font of each run
 * carried through `ConservationRun`, for two joins on one document.
 *
 * The one wrong join left: a page of search results where a snippet is joined to the next result's title, which is
 * in lower case and read right after it. Nothing separates the two without reading the meaning.
 * WRITTEN LIMIT (16/12/2026): a RUNNING HEADER is joined to a page that opens mid-sentence. 16-assistant-virtuel p13:
 * « … (DÉCEMBRE 2024) Non classifié 13 » then « constituent néanmoins … »: the header ends on its page number, no
 * sentence end; Word paints the header first, so its last words and the body's first are read in a row; « 13 » and
 * « constituent » are both 11 pt. The reader knows the header is furniture (`extractor/pdf-document-scale.ts`) and keeps
 * it its own paragraph, but this rule sees only the published text and the word links: nothing in them names furniture.
 * To lift it, the furniture must travel with the published page (a fact of the unit, from the caller). Tried in thought
 * and set aside: « all six edge words at one size » (the header's « Non classifié » is 10 pt) would hold this page by an
 * accident of its fonts, and no measure of the joins it would cost was made.
 * Two consecutive headings are not joined: measured, the rule would join a report title with « Executive Summary ».
 *
 * The page text is the client's: it stays in memory only, like the verdict it reads.
 */

import { collapseBlanks } from "doc-ir/internal";
import { readMarker } from "../lists";
import { endsSentence } from "../sentences";
import {
  conservationKey,
  type ConservationVerdict,
  type PageEdit,
  type PublishedPage,
  type SourceWordLink,
} from "doc-ir";

/** How many words each side of the cut must bring, read in a row by the PDF (fewer when the unit has fewer).
 *  Simulated on 39 French and English PDFs: 41 joins with three words, 48 with one; the stricter window is kept. */
const EDGE_WORD_COUNT = 3;

/** « suite de la phrase » yes, « iPhone » no. */
const startsLowercaseWord = (text: string): boolean => /^\p{Ll}+(?![\p{L}\p{N}])/u.test(text);

/** A unit opening on a token of one letter: a bullet drawn with a symbol font, not a word carried over. */
const startsWithSingleLetterToken = (text: string): boolean => conservationKey(text.split(/\s+/)[0] ?? "").length <= 1;

/** The text of one unit as this rule reads it: the texts of its blocks joined by a space, since a line break inside
 *  a paragraph ends a block. */
const readUnitText = (page: PublishedPage, blocks: readonly number[]): string =>
  collapseBlanks(blocks.map((blockIndex) => page.blocks[blockIndex] ?? "").join(" "));

/** Whether a page word is linked to a source word; `null` marks a page word the conservation check could not link. */
const isSourceWordLink = (link: SourceWordLink | null): link is SourceWordLink => link !== null;

/** Whether the PDF reads `tail` then `head` as source words in a row, the two edge words at one size. */
const isReadInARow = (tail: readonly (SourceWordLink | null)[], head: readonly (SourceWordLink | null)[]): boolean => {
  if (tail.length === 0 || head.length === 0) return false;
  const links = [...tail, ...head];
  if (!links.every(isSourceWordLink)) return false;
  for (let index = 1; index < links.length; index++) {
    if (links[index]!.index !== links[index - 1]!.index + 1) return false;
  }
  const tailLast = links[tail.length - 1]!;
  const headFirst = links[tail.length]!;
  return Math.abs(tailLast.lastSize - headFirst.firstSize) < 0.01;
};

/** Whether the published text reads as one sentence cut in two: the first unit does not end it and the second carries
 *  it on, opening neither on a list marker nor on a token of one letter. */
const hasContinuationShape = (firstText: string, secondText: string): boolean => {
  if (firstText.length === 0 || endsSentence(firstText)) return false;
  if (!startsLowercaseWord(secondText)) return false;
  if (readMarker(secondText) !== undefined) return false;
  return !startsWithSingleLetterToken(secondText);
};

/** Whether the re-checked page is no worse than the original in any way. The caller applies the joins and re-checks,
 *  because it writes the page; the rule for keeping or undoing them stays here, so that no caller keeps a page that
 *  lost a letter. */
export const isParagraphJoinNoWorse = (before: ConservationVerdict, after: ConservationVerdict): boolean =>
  after.decision !== "abstain" &&
  (after.decision !== "lost" || before.decision === "lost") &&
  after.lostLetters <= before.lostLetters &&
  after.gluedWords <= before.gluedWords &&
  after.unmatchedPageWords <= before.unmatchedPageWords;

/**
 * The joins this rule proves, as edits for the caller to apply to its own page; it writes nothing, since joining two
 * paragraphs is knowledge of one markup.
 *
 * It abstains with no `units` from the caller (it cannot know what a unit is on its own), with a verdict that abstains
 * (the links between page words and source words are then not trusted), for a unit the caller did not mark
 * `joinable`, and when anything of the page sits between the two units.
 */
export function cutParagraphEdits(
  page: PublishedPage,
  verdict: ConservationVerdict,
): { edits: PageEdit[]; joined: number } {
  const units = page.units;
  if (units === undefined || verdict.decision === "abstain") return { edits: [], joined: 0 };

  const unitSourceLinks: readonly (readonly (SourceWordLink | null)[])[] = units.map((unit) =>
    unit.blocks.flatMap((blockIndex) => verdict.sourceOfPageWords[blockIndex] ?? []),
  );

  const isCutAfter = (unitIndex: number): boolean => {
    const firstUnit = units[unitIndex]!;
    const secondUnit = units[unitIndex + 1]!;
    if (!firstUnit.joinable || !secondUnit.joinable || !firstUnit.adjacentToNext) return false;
    const firstText = readUnitText(page, firstUnit.blocks);
    const secondText = readUnitText(page, secondUnit.blocks);
    if (!hasContinuationShape(firstText, secondText)) return false;
    return isReadInARow(
      unitSourceLinks[unitIndex]!.slice(-EDGE_WORD_COUNT),
      unitSourceLinks[unitIndex + 1]!.slice(0, EDGE_WORD_COUNT),
    );
  };

  // Right to left, so that applying a join never shifts a unit still to be looked at.
  const edits: PageEdit[] = [];
  for (let unitIndex = units.length - 2; unitIndex >= 0; unitIndex--) {
    if (isCutAfter(unitIndex)) edits.push({ kind: "join-units", unit: unitIndex });
  }
  return { edits, joined: edits.length };
}
