/** FAMILY « LABELLED FIGURES »: two lines at one left or at one right, each WHOLE a label, a colon and a figure
 *  (`isLabelledFigure`): « Date de télétransmission : 29/09/2022 » then « Date de réception préfecture :
 *  29/09/2022 » (49-GrandSoissons p27, review of 18/12/2026). The widest lines of the block set its margin, so the next
 *  line's « Date » found no room and the two were joined. STACKED FACTS (`./stacked-facts.ts`) reads labels of two words
 *  at most; here the label is free and the end of BOTH lines is read: prose does not end two lines in a row on a colon
 *  and a figure alone.
 *  AT ONE RIGHT: three right-aligned facts beside an icon (06-sshrcs p117: « Confirmed committee members: 1,030 »,
 *  « Completed self-identification questionnaires: 592 », « Response rate: 57.5% », all ending at one x). The room of a
 *  right-aligned line is on its left, so the next word never « fits » at its right end.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { SAME_LINE_PT } from "../rules";
import type { BreakFamily } from "./index";

/** A longer line is prose: the longest measured is 49 characters (06-sshrcs p117). Starting value to calibrate. */
const MAX_CHARS = 80;
/** What follows the colon: digits with their separators, signs and unit signs, nothing else. */
const FIGURE = /^[\d\s.,/%€$£+−–-]+$/u;

/** One colon, a label holding a letter before it and no sentence end, a figure alone after it. */
const isLabelledFigure = (text: string): boolean => {
  const line = text.trim();
  if (line.length > MAX_CHARS) return false;
  const colon = line.indexOf(":");
  if (colon < 0) return false;
  const label = line.slice(0, colon);
  const value = line.slice(colon + 1);
  return /\p{L}/u.test(label) && !/[.;!?]\s/u.test(label) && /\d/u.test(value) && FIGURE.test(value);
};

export const LABELLED_FIGURES: BreakFamily = {
  name: "labelled figures",
  breaks: true,
  applies: ({ previous, line }) =>
    (Math.abs(previous.left - line.left) <= SAME_LINE_PT || Math.abs(previous.right - line.right) <= SAME_LINE_PT) &&
    isLabelledFigure(previous.text) &&
    isLabelledFigure(line.text),
  specimens: [
    {
      file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
      page: 27,
      blocks: [/^Date de télétransmission : 29\/09\/2022$/u, /^Date de réception préfecture : 29\/09\/2022$/u],
      date: "2026-12-18",
      why: "review of 18/12: two dated lines of a stamp published as one paragraph",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 117,
      blocks: [
        /^Confirmed committee members: 1,030$/u,
        /^Completed self-identification questionnaires: 592$/u,
        /^Response rate: 57\.5%$/u,
      ],
      date: "2026-12-18",
      why: "review of 18/12: three right-aligned facts published as one run",
    },
  ],
};
