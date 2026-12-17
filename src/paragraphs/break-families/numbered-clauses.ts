/** FAMILY « NUMBERED CLAUSES »: the clauses of a contract or a tender, each opening on its number set apart by a tab
 *  (« 4.29<tab>In the event… », « 4.15.1<tab>disclosure… », « (c)<tab>that fails… »). The list markers
 *  (`lists/list.ts#readMarker`) read neither a decimal clause number nor a bracketed letter, and the general rule finds no
 *  room: a clause that ends near the margin leaves 10.3 pt where « 4.29 » needs 23.4 (10-lpc p18), « (c) » 12.7 pt
 *  where 12.5 are left (p14). Each clause was glued to the one above (review of 17/12/2026: 10-lpc p14, p16, p18).
 *  Two readings must agree:
 *   - the TEXT: the line opens on a clause number (two numbers or more joined by stops, or a letter, a Roman numeral or a
 *     number in brackets), and the line above ENDS a clause (a sentence end, a semicolon or a colon: `endsSentence`);
 *   - the GEOMETRY: the number is a run of its own (`Line.lead`), set apart from the clause's text by a jump of
 *     position, as a tab sets it. A number inside the run of its line (« 4.29 per cent of workers… ») is prose.
 *  No position is asked: a clause opens flush with the one above (p14 « (b) » then « (c) »), further left (p18 « 4.29 »
 *  under the text of « 4.28.2 »), or further right after a colon (p16 « 4.15.1 »).
 *  Written limit: a sentence that opens a line on a decimal number set as a run of its own, after a sentence end, is
 *  cut there; none seen in the fixtures of 17/12/2026.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { endsSentence } from "../../sentences";
import type { BreakFamily } from "./index";

/** A clause number: « 4.29 », « 4.15.1 », « 4.15.1. », « (c) », « (iv) », « (12) ». */
const CLAUSE_NUMBER = /^(?:\d{1,3}(?:\.\d{1,3})+\.?|\((?:\p{L}|[ivxlcIVXLC]{1,5}|\d{1,2})\))$/u;

export const NUMBERED_CLAUSES: BreakFamily = {
  name: "numbered clauses",
  breaks: true,
  applies: ({ previous, line }) => {
    const label = line.lead?.text.trim();
    return (
      label !== undefined &&
      CLAUSE_NUMBER.test(label) &&
      line.text.trimStart().startsWith(label) &&
      endsSentence(previous.text)
    );
  },
  specimens: [
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 14,
      blocks: [
        /^\(b\) for the provision of false, inaccurate or misleading information;$/u,
        /^\(c\) that fails to respond/u,
      ],
      date: "2026-12-17",
      why: "review of 17/12: « (b) … » and « (c) … », two clauses flush with each other, published as one paragraph",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 16,
      blocks: [
        /^4\.14 The contents of this ITT.*save as described below\.$/u,
        /^4\.15 Tenderers may use/u,
        /^4\.15\.1 disclosure is for/u,
      ],
      date: "2026-12-17",
      why: "review of 17/12: « 4.14 », « 4.15 » and « 4.15.1 » glued into one paragraph",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 18,
      blocks: [/^4\.28\.2 the Authority considers.*remedy the COI\.$/u, /^4\.29 In the event a Tender is accepted/u],
      date: "2026-12-17",
      why: "review of 17/12: « 4.28.2 … » and « 4.29 … » glued",
    },
  ],
};
