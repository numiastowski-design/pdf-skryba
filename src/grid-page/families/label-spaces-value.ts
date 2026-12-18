/** FAMILY « LABEL, SPACES, VALUE »: consecutive lines « Toolbar icon:    GREEN circle… », « Banner:          GREEN… »,
 *  each a label ending on a colon, typed spaces, a value. The spaces were typed to line the values up and do not (a
 *  proportional font): the white is one empty square wide on the shortest label only, so that line alone came out as two
 *  blocks far apart, its siblings as plain lines. Measured condition, two readings that must agree:
 *  1. THE TEXT: the row is two pieces, the first ending on a colon (`GridRowFacts.labelled`).
 *  2. A SIBLING: the row just above or just under it, at most `SIBLING_PITCH_EM` away, opens at the same left edge
 *     (`SAME_LEFT_PT`) on a label and its value too, and stands in ONE piece: the general rule reads it as a line; its
 *     value starts at another x (more than `SAME_LEFT_PT`): no column holds the values.
 *  DECISION: the row is read whole, as its sibling is. It does not spread: a row needs a sibling in one piece next to
 *  it, so a block of labels whose values all stand apart keeps its columns, and so does a page foot (« Version 4 »,
 *  « Page 4 of 9 », 38-SOP p4: no colon, no sibling).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { GridFacts, GridFamily, GridRowFacts } from "./index";

/** Starting value to calibrate: two sibling rows are at most this many font sizes apart, baseline to baseline. Measured
 *  18/12/2026, signed_verified p1: siblings 1.09 em apart, the line of the paragraph above them 2.18 em. */
const SIBLING_PITCH_EM = 2;
/** Two left edges this close are one. Starting value to calibrate. Measured 18/12/2026, signed_verified p1: labels 0.0 pt
 *  apart, values 4.3 and 6.7 pt apart. */
const SAME_LEFT_PT = 1;

const isSame = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_LEFT_PT;

/** Whether `other`, a row next to `row`, is its sibling in one piece (condition 2). */
const isPlainSibling = (row: GridRowFacts, other: GridRowFacts | undefined, valueLeft: number): boolean =>
  other?.pieces.length === 1 &&
  other.labelled !== undefined &&
  isSame(other.pieces[0]!.left, row.pieces[0]!.left) &&
  !isSame(other.labelled.valueLeft, valueLeft) &&
  Math.abs(row.y - other.y) <= SIBLING_PITCH_EM * row.size;

const labelRows = ({ rows }: GridFacts): ReadonlySet<number> => {
  const whole = new Set<number>();
  for (const [index, row] of rows.entries()) {
    const value = row.pieces[1];
    // The label's colon ends the FIRST piece: its value opens the second one.
    if (row.pieces.length !== 2 || value === undefined || row.labelled?.valueLeft !== value.left) continue;
    if ([rows[index - 1], rows[index + 1]].some((other) => isPlainSibling(row, other, value.left))) whole.add(index);
  }
  return whole;
};

export const LABEL_SPACES_VALUE: GridFamily = {
  name: "label, spaces, value",
  wholeRows: labelRows,
  specimens: [
    {
      file: "pdf/pdfjs-tests/signed_verified.pdf",
      page: 1,
      paragraphs: [
        "Toolbar icon: GREEN circle with white check.",
        'Banner: GREEN. "Document signed and verified".',
        'Status row: GREEN check, "Status: Signature verified".',
      ],
      date: "2026-12-18",
      why: "four lines alike, « Banner: » alone published as two columns far apart",
    },
  ],
};
