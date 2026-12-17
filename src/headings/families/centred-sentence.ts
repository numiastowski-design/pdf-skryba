/** FAMILY « CENTRED SENTENCE »: a centred line at a heading size that is a SENTENCE, closed by a full stop after a word
 *  (31-Guide p2, 17/12/2026: « AVANT le 26 avril 2024 minuit, dernier délai. », 14 pt bold red, centred, the size of the
 *  page's sections, over an 11 pt body). It is a warning set big, not a section: the owner, 17/12/2026, wants it a bold
 *  paragraph, its centring kept.
 *  Condition, two readings that must agree: the alignment measured on the page (`center`) and the text's end (a letter,
 *  then a full stop). No threshold.
 *  Measured 17/12/2026 on the 193 PDFs of the fixtures: 4 headings end on a letter and a full stop, 3 of them set left
 *  and real sections (04-nserc p23 « 7.1 Barrier: … transportation. », 02-jvmalin p14 « ⚙ Webservice: … arrêt. »,
 *  12-orn p118 « I still need help! » by its « ! »); the one centred is this warning.
 *  The bias, written: a centred section title closed by a full stop becomes a paragraph, its words, bold and centring
 *  kept. Called by: `./index.ts`. */
import type { HeadingFamily } from "./facts";
import { folded, headingText } from "./facts";

const ENDS_A_SENTENCE = /\p{L}\.$/u;

export const CENTRED_SENTENCE: HeadingFamily = {
  name: "centred sentence",
  demotes: ({ blocks }) =>
    new Set(
      blocks.flatMap((block, index) =>
        block.kind === "heading" && block.align === "center" && ENDS_A_SENTENCE.test(folded(headingText(block)))
          ? [index]
          : [],
      ),
    ),
  specimens: [
    {
      file: "pdf/31-Guide-Demarche-AAP-LibreOffice.pdf",
      page: 2,
      text: "AVANT le 26 avril 2024 minuit, dernier délai.",
      headingsKept: ["III – COMPLÉTEZ ET SUIVEZ VOTRE DOSSIER"],
      date: "2026-12-17",
      why: "the owner, on the published page: a warning published as a big heading must be a bold paragraph",
    },
  ],
};
