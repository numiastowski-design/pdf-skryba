/** FAMILY « DASHED ITEMS » (owner's decision of 17/12/2026): lines opening on a dash are list items when at least TWO
 *  consecutive ones open on the same dash at the same x. Until then a dash opened a list only set a TAB from its text
 *  (`./bullet-runs.ts#TAB_LEAD_CHARS`), and a dash typed in its text never (`./list.ts#DASH`, `./typed-marker-run.ts`):
 *  47-GrandSoissons p7-p20 (a dash then « Courbe de Taux… », the dash glued in its run or set a space from its text),
 *  48-Programme p5-p14 (in table cells, `tables/render/cell-list-leads.ts`) and 51-Programme p6-p7 (« − », a tab from
 *  its text, thrown back to paragraphs by a minus sign inside an item) kept every dash as a character.
 *
 *  CONDITION, measured facts only:
 *   - the line opens on « - », « – » or « − », then a blank, then a character that is neither a blank nor a DIGIT: a dash
 *     before a number is a minus sign (« - 5 % »), never an item;
 *   - at least two consecutive items open on the SAME dash at the SAME x (`SAME_LINE_PT`): a lone dash is dialogue, a
 *     minus, or a scan's noise (« - ROBERT », « -30- »), and stays text. The other conditions are the ones of the rule
 *     that reads the run (typed run, simple run, cell list).
 *  The two readings: the TEXT (the same dash opening each item) and the GEOMETRY (the items on one x).
 *  DECISION: one list, the dash removed (the list draws its bullet).
 *  A DASH INSIDE AN ITEM is the author's text (« eiθ − e-iθ », 51 p7; « Vallée - CS 91142 »), not a second item set
 *  beside the first, unless an item's capital follows it (`hasDashItemAgain`): only then does it stop the run as two
 *  bulleted columns read as one line would (`./bullet-runs.ts`, GUARD 1).
 *  Specimens (17/12/2026): fixtures/pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf p7, p8;
 *  fixtures/pdf/48-Programme-Terminale-Spe-Word2010.pdf p5, p10, p14; fixtures/pdf/51-Programme-Terminale-Maths-Word2010.pdf
 *  p6, p7 (`../paragraphs/marker-lists.fixtures.test.ts`).
 *  WRITTEN LIMITS (17/12/2026), no word lost in any:
 *   - two lines of dialogue in a row, each on one line and both at one x, read as two items: the dash becomes the list's
 *     bullet;
 *   - a lone dashed item whose segment holds no dashed run stays a paragraph opening on its dash, even when the list it
 *     ends began on the page before: 47-GrandSoissons p17 opens on « - réaliser au moyen des fonds octroyés… », the six
 *     items above it on p16. Pages are read one by one; the echo of a lone item looks inside its own segment only.
 *  Pure. */

/** The dashes that open an item. */
export const ITEM_DASHES: ReadonlySet<string> = new Set(["-", "–", "−"]);

/** Is this text one of the dashes that open an item? */
export const isItemDash = (text: string): boolean => ITEM_DASHES.has(text);

/** A dash, a blank, then a character that is no blank and no digit. */
const DASH_ITEM = /^\s*([-–−])\s+(?=[^\s\d])/u;

/** The dash a text opens an item with, and how many characters the dash and its blanks take; nothing otherwise. */
export function readDashItem(text: string): { dash: string; length: number } | undefined {
  const match = DASH_ITEM.exec(text);
  return match === null ? undefined : { dash: match[1]!, length: match[0].length };
}

/** The item's dash again inside its text, opening another item: a blank, the dash, a blank, a capital. */
export const hasDashItemAgain = (text: string, dash: string): boolean =>
  new RegExp(`\\s${dash}\\s+\\p{Lu}`, "u").test(` ${text}`);
