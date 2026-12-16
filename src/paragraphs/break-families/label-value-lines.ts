/** FAMILY « LABEL-VALUE LINES »: short lines stacked at one left, each a label closed by a colon and its value in the
 *  other weight (« Parent Table: ORN_ROAD_CLASS », « Primary Key(s): EVENT_ID », « Data Type: NUMBER (13) », the
 *  label regular, the value bold). The general rule reads the segment's widest line as its margin: in a segment of three
 *  such lines the first is the widest, so it « reaches the margin » and the second was joined to it (12-orn p101-p108,
 *  review of 16/12/2026). STACKED FACTS (`./stacked-facts.ts`) needs one first-word shape on both lines; here the labels
 *  differ (« Aa Aa: », « Aa Aa(a): »).
 *  Two readings must agree, on BOTH lines: the text opens on a label of at most `MAX_LABEL_WORDS` words closed by a
 *  colon, and the weight changes at that colon (a bold label and a regular value, or the reverse). Prose wrapping
 *  across a colon keeps one weight; a label set in the weight of its value is left to the general rule.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { Line } from "../../model";
import { SAME_LINE_PT } from "../rules";
import type { BreakFamily } from "./index";

/** Starting value to calibrate: the labels measured are 2 words (« Parent Table: », « Primary Key(s): »,
 *  « Data Type: »); a colon after more words is a sentence's. */
const MAX_LABEL_WORDS = 3;

/** A label of 1 to `MAX_LABEL_WORDS` words closed by a colon, then a value. */
const LABEL = new RegExp(String.raw`^\s*(?:\S+\s+){0,${String(MAX_LABEL_WORDS - 1)}}\S*:(?=\s*\S)`, "u");

/** The weight of the line's text at a character offset, and of the first inked character from an offset on. */
const weightAt = (line: Line, offset: number, inkedOnly: boolean): boolean | undefined => {
  let start = 0;
  for (const run of line.runs) {
    const end = start + run.text.length;
    if (end > offset) {
      const from = Math.max(0, offset - start);
      if (!inkedOnly || run.text.slice(from).trim().length > 0) return run.isBold;
    }
    start = end;
  }
  return undefined;
};

/** The line opens on a label closed by a colon, and its value is set in the other weight. */
const isLabelValueLine = (line: Line): boolean => {
  const label = LABEL.exec(line.text);
  if (label === null) return false;
  const colon = label[0].length - 1;
  const labelWeight = weightAt(line, colon, false);
  const valueWeight = weightAt(line, colon + 1, true);
  return labelWeight !== undefined && valueWeight !== undefined && labelWeight !== valueWeight;
};

export const LABEL_VALUE_LINES: BreakFamily = {
  name: "label-value lines",
  breaks: true,
  applies: ({ previous, line }) =>
    Math.abs(previous.left - line.left) <= SAME_LINE_PT && isLabelValueLine(previous) && isLabelValueLine(line),
  specimens: [
    {
      file: "docx-heading-reel/12-orn_road_net_element_-_user_guide-Word.pdf",
      page: 102,
      blocks: [/^Parent Table: ORN_ROAD_CLASS$/u, /^Parent Table: ORN_ROUTE_NAME$/u],
      date: "2026-12-16",
      why: "review of 16/12: « Parent Table: … » and « Primary Key(s): … », two lines of the PDF, published as one paragraph",
    },
  ],
};
