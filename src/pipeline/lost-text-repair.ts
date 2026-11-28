/**
 * Decides where a passage the render lost goes back into the published page, as its own unit between the two adjacent
 * units that hold its source neighbours. It hands the caller the edit and the letters it puts back, or why it
 * abstains; applying the edit, re-checking the page and keeping or undoing the repair are the caller's.
 *
 * THE RULE. A lost passage is a run of consecutive source words neither reading of the conservation check found. Its
 * neighbours are the source words right before and right after it. It goes back only when:
 *  - each neighbour is a word the page matched (not an alternate text, a list number or a re-spacing: those have no
 *    single place in the page);
 *  - the neighbour before is the last word of a paragraph or heading unit, the one after the first word of the next
 *    unit, with nothing between the two;
 *  - at the start or the end of the document, the one neighbour opens the page's first block, or closes its last one.
 * Anything else abstains by name and the page stays « lost »: a loss inside a paragraph, a table cell or a list, or an
 * image between the two paragraphs. A paragraph cut in the wrong place reads as if nothing were wrong; a « N characters
 * are not published » notice does not.
 *
 * THE UNDO IS THE CALLER'S. This module hands back only what the re-check needs: for each passage placed, the edit
 * and the number of letters it puts back (`LostTextInsertion`); for each passage left out, why
 * (`LostTextAbstention`). A caller that wants an exact repair keeps it only when the lost letters drop by exactly the
 * letters handed back and nothing else of the page moves.
 *
 * WHERE IT LANDS IS THE SOURCE'S ORDER, NOT THE RENDER'S. The neighbours are read in content stream order. Measured on
 * 871 paragraphs cut from 45 renders: 426 put back with the page's letters exactly as before, 22 put back elsewhere,
 * where the content stream reads them; some of those read better than the render did, some worse (a second column read
 * line by line). Tried and not kept: also requiring the blocks on each side to follow the source's order. It caught 8
 * of the 22 and cost 17 exact repairs. Text back in the page is what search needs; a paragraph slightly out of place
 * is the lesser defect.
 *
 * The page text is the client's: it stays in memory only, like the verdict it reads.
 */

import {
  conservationKey,
  wordKeysOf,
  type LostPassage,
  type PageEdit,
  type PageWordAt,
  type PublishedPage,
} from "doc-ir";

/** Why a lost passage was not put back: a closed list. */
export type LostTextAbstention =
  | "no-anchor"
  | "anchor-unmatched"
  | "anchors-out-of-order"
  | "anchor-in-container"
  | "loss-inside-block"
  | "blocks-not-adjacent";

/** One passage placed: the edit the caller applies, and the letters it puts back, for the caller's accounting. */
export interface LostTextInsertion {
  edit: PageEdit;
  letters: number;
}

/** Whether `later` sits strictly after `earlier` in the page's reading order (block, then word). */
const isAfterInPageOrder = (later: PageWordAt, earlier: PageWordAt): boolean =>
  later.block > earlier.block || (later.block === earlier.block && later.word > earlier.word);

/** Where each lost passage goes, as an edit for the caller to apply, or why it goes nowhere.
 *
 * It reasons on the page's units (`PublishedPage.units`), never on markup. The reason of each abstention travels to the
 * caller, so that a reader of the result knows why nothing was repaired.
 *
 * `units` absent (the caller cannot say what a unit is): every passage abstains with `anchor-in-container`, the same
 * answer as for a page whose anchors sit where a paragraph may not go.
 */
export function placeLostPassages(
  page: PublishedPage,
  passages: readonly LostPassage[],
): { insertions: LostTextInsertion[]; abstentions: LostTextAbstention[] } {
  const insertions: LostTextInsertion[] = [];
  const abstentions: LostTextAbstention[] = [];
  if (passages.length === 0) return { insertions, abstentions };
  const units = page.units;
  const wordCountByBlock = page.blocks.map((text) => wordKeysOf(text).length);
  const lastBlock = wordCountByBlock.length - 1;
  const findUnitOfBlock = (block: number): number => units?.findIndex((unit) => unit.blocks.includes(block)) ?? -1;

  /** The anchor's unit, or why it cannot anchor. */
  const findAnchorUnit = (anchor: PageWordAt, side: "before" | "after"): number | LostTextAbstention => {
    const unitIndex = findUnitOfBlock(anchor.block);
    if (unitIndex < 0 || units?.[unitIndex]?.paragraphOrHeading !== true) return "anchor-in-container";
    // The loss must sit at the unit's edge: the anchor before is the unit's last word, the anchor after its first.
    const neighbourBlock = side === "before" ? anchor.block + 1 : anchor.block - 1;
    const isAtEdge = side === "before" ? anchor.word === (wordCountByBlock[anchor.block] ?? 0) - 1 : anchor.word === 0;
    if (!isAtEdge || findUnitOfBlock(neighbourBlock) === unitIndex) return "loss-inside-block";
    return unitIndex;
  };

  /** The unit the passage goes after (`-1`: before the first unit), or why it goes nowhere. */
  const placePassage = (passage: LostPassage): number | LostTextAbstention => {
    const { before, after } = passage;
    if (before === "unanchored" || after === "unanchored") return "anchor-unmatched";
    if (before === "document-edge" && after === "document-edge") return "no-anchor";
    if (before !== "document-edge" && after !== "document-edge" && !isAfterInPageOrder(after, before))
      return "anchors-out-of-order";
    const unitBefore = before === "document-edge" ? undefined : findAnchorUnit(before, "before");
    if (typeof unitBefore === "string") return unitBefore;
    const unitAfter = after === "document-edge" ? undefined : findAnchorUnit(after, "after");
    if (typeof unitAfter === "string") return unitAfter;
    // At the start of the document, the passage goes before the unit that opens the page's first block.
    if (unitBefore === undefined) {
      if (unitAfter === undefined || after === "document-edge" || after.block !== 0) return "no-anchor";
      return unitAfter - 1;
    }
    // At the end of the document, the passage goes after the unit that closes the page's last block.
    if (unitAfter === undefined) {
      if (before === "document-edge" || before.block !== lastBlock) return "no-anchor";
      return unitBefore;
    }
    if (unitAfter !== unitBefore + 1 || units?.[unitBefore]?.adjacentToNext !== true) return "blocks-not-adjacent";
    return unitBefore;
  };

  for (const passage of passages) {
    const placement = placePassage(passage);
    if (typeof placement === "string") {
      abstentions.push(placement);
      continue;
    }
    insertions.push({
      edit: { kind: "insert-unit-after", unit: placement, text: passage.sourceWords.join(" ") },
      letters: passage.sourceWords.reduce((letterTotal, word) => letterTotal + conservationKey(word).length, 0),
    });
  }
  return { insertions, abstentions };
}
