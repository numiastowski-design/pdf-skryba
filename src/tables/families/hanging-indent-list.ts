/** FAMILY « HANGING-INDENT LIST »: a borderless grid of two columns whose first column holds, on every row that has
 *  anything in it, one lone list marker (« → », « • », « 1. »…) and nothing else, its text in the second column. It is a
 *  list set with a hanging indent, the marker one tab before its text, which the alignment path reads as two aligned
 *  columns. 04-nserc p10 (15/12/2026): five one-line arrow items published as a 5 × 2 table, the arrow alone in every
 *  first cell; the same items on p15, wrapped, came out as paragraphs. Refused, the grid leaves the page to the prose
 *  reading, whose simple run makes the list (`lists/list.ts#findBulletRuns`).
 *  Facts measured on 04-nserc p10: first column « → » × 5, second column the item's text × 5; no row without a marker.
 *  The marker set is the simple run's own (`isSimpleRunMarker`): the family refuses only what the prose can make a list.
 *  Decides: the condition of this family. NOT here: where families apply (`./index.ts`).
 *  Called by: `./index.ts`. */
import { isSimpleRunMarker } from "../../lists";
import type { AlignedGridFamily } from "./index";

/** A lone marker is an item, not a list (the lists' own `MIN_ITEMS`). */
const MIN_ITEMS = 2;

export const HANGING_INDENT_LIST: AlignedGridFamily = {
  name: "hanging-indent list",
  refuses: ({ cellTexts }) => {
    const items = cellTexts.filter((row) => row[0] !== "");
    return (
      cellTexts.every((row) => row.length === 2) &&
      items.length >= MIN_ITEMS &&
      items.every(([marker, text]) => isSimpleRunMarker(marker!) && text !== "")
    );
  },
  specimens: [
    {
      file: "docx-heading-reel/04-nserc-accessibility-plan-2022-english-Word.pdf",
      page: 10,
      items: 5,
      date: "2026-12-15",
      why: "the owner's review: five arrow items published as a table (arrow | text), « should be a bullet list »",
    },
  ],
};
