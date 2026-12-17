/** FAMILY « SUBTITLE UNDER A TITLE »: on a document's first page, a line in a REGULAR weight set right under a BOLD
 *  title, bigger than the body but smaller than the title (30-Bulletin p1, 17/12/2026: « Periode 2 - classe de 4e B »,
 *  11 pt Helvetica under an 18 pt Helvetica-Bold title, over a 9 pt body). The size scale makes it a heading; on the page
 *  it is the title's subtitle, plain text. The owner, 17/12/2026: it must be a paragraph.
 *  Condition, two readings that must agree: the weight (no inked inline of the heading bold, while the heading right
 *  above it is bold through) and the rank (the heading above is of a higher level, a bigger size). Consecutive regular
 *  headings under the same title are taken back together (a subtitle of two lines in two blocks). First page only.
 *  No threshold.
 *  Measured 17/12/2026 on the 193 PDFs of the fixtures, the headings this condition takes on page 1, against the page:
 *  cover lines under a bold title, regular and small (01 and 02 « Ministry of the Solicitor General », 07-gba
 *  « October 2024 », 14, 15 « Novembre 2025 », 16 « Direction de la science des données… », 07-moj « June 2025 »,
 *  30). Off page 1, the same condition holds real sections (51 p2 « Intentions majeures » under « Préambule », 51 p5):
 *  hence page 1 only.
 *  The bias, written: a first section set regular right under a bold document title, on page 1, becomes a paragraph
 *  (its words kept, smaller). A bold title whose font names no weight reads regular and takes nothing back.
 *  Called by: `./index.ts`. */
import type { HeadingFamily } from "./facts";
import { weightOf } from "./facts";

export const SUBTITLE_UNDER_TITLE: HeadingFamily = {
  name: "subtitle under a title",
  demotes: ({ pageIndex, blocks }) => {
    const indexes = new Set<number>();
    if (pageIndex !== 0) return indexes;
    let titleLevel: number | undefined;
    blocks.forEach((block, index) => {
      if (block.kind !== "heading") {
        titleLevel = undefined;
        return;
      }
      const weight = weightOf(block);
      if (titleLevel !== undefined && weight === "regular" && block.level > titleLevel) {
        indexes.add(index);
        return;
      }
      titleLevel = weight === "bold" ? block.level : undefined;
    });
    return indexes;
  },
  specimens: [
    {
      file: "pdf/30-Bulletin-Fusion-Et-Couleur.pdf",
      page: 1,
      text: "Periode 2 - classe de 4e B",
      headingsKept: ["Fiche de suivi des competences"],
      date: "2026-12-17",
      why: "the owner, on the published page: small plain text published as a heading must be a paragraph",
    },
  ],
};
