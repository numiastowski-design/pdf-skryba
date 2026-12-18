/** Which run of a line is a raised note call or ordinal suffix, published as a `sup` inline by the page flow
 *  (`lines/pdf-lines.ts`); and a note NUMBER that opens its note. Moved here from `extractor/pdf-lines.ts` (now `lines/`) on
 *  10/12/2026 with the thresholds it reads.
 *  Not here: hanging the run back on its line (`./reseat.ts`), the table cells' calls (`tables/render/cell-text.ts`). */
import {
  LEADING_CALL_GAP_EM,
  SUPERSCRIPT_MAX_RISE_EM,
  SUPERSCRIPT_MAX_SIZE_RATIO,
  SUPERSCRIPT_MIN_RISE_EM,
} from "./rules";
import { isFamilyNoteNumber } from "./families";

/** What the rule reads of a run: its box, its text and its size. */
export interface CallReading {
  x: number;
  y: number;
  width: number;
  fontSize: number;
  text: string;
}

/**
 * A NOTE CALL OR AN ORDINAL SUFFIX IS A TOKEN OF ITS OWN (« Money2. », « 0.5th »). An item that FOLLOWS the host's first
 * item, is smaller than `SUPERSCRIPT_MAX_SIZE_RATIO` of the host's size and raised between `SUPERSCRIPT_MIN_RISE_EM` and
 * `SUPERSCRIPT_MAX_RISE_EM` of it (the rule that hung it back on its line, `./reseat.ts`) is published as a
 * `sup` inline: a reader or a search index sees « Money 2. », not « Money2. », while the text stays the document's
 * (« 18th »: `<sup>` never ends a word for the conservation check). A space in the text was refused: it would write
 * « 18 th », a letter-spaced ordinal the document does not have.
 */
export const isRaisedCall = <T extends CallReading>(item: T, host: T | undefined, size: number): boolean => {
  if (host === undefined || item === host || item.text.trim() === "") return false;
  if (!(item.x > host.x)) return opensAsNoteNumber(item, host, size);
  return isSmallAndRaised(item, host, size);
};

const isSmallAndRaised = (item: CallReading, host: CallReading, size: number): boolean => {
  const rise = item.y - host.y;
  return (
    item.fontSize <= SUPERSCRIPT_MAX_SIZE_RATIO * size &&
    rise > SUPERSCRIPT_MIN_RISE_EM * size &&
    rise <= SUPERSCRIPT_MAX_RISE_EM * size
  );
};

/**
 * A NOTE NUMBER OPENS ITS NOTE. The small raised digit at the foot of a column is reseated onto the line it opens
 * (`./rules.ts#LEADING_CALL_GAP_EM`); it is then the line's FIRST item, and « follows nothing », so it would be
 * published as a plain number that no paragraph rule could tell from a first word. A leading DIGIT run that ends within
 * that same gap before the host is the note's number, and is marked like a call. So is ONE lowercase letter (10/12/2026:
 * the table notes « a », « b », « e » of the SSHRC report read « aAwards data… »); a raised word or capital still
 * follows nothing (`lines/pdf-lines.sup.test.ts`). Past that gap, or past the call's own size, a family decides
 * (`./families/index.ts`: « 58 », « (1) », « * »).
 */
const opensAsNoteNumber = (item: CallReading, host: CallReading, size: number): boolean => {
  const text = item.text.trim();
  const gapEm = (host.x - (item.x + item.width)) / size;
  if (gapEm < 0) return false;
  const isGeneral =
    /^(?:\d+|\p{Ll})$/u.test(text) && gapEm <= LEADING_CALL_GAP_EM && isSmallAndRaised(item, host, size);
  const facts = { text, gapEm, sizeRatio: item.fontSize / size, riseEm: (item.y - host.y) / size };
  return isGeneral || isFamilyNoteNumber(facts);
};
