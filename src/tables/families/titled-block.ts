/** FAMILY « TITLED BLOCK »: a one-column ruled grid whose first row is a filled title bar over rows of plain text. The
 *  general one-text-column rule published it flat (26/10/2026, aimed at framed boxes), though the same block is a table
 *  where its rows below hold two columns on the page: `48-Programme` « Thème 1 » p5, « Thème 2 » p10; « Thème 3 » p13
 *  stops at the foot of the page before its columns and came out as a title and paragraphs (18/12/2026).
 *  The condition, two readings that agree:
 *   - THE RULES draw the top, the bottom and every boundary between the rows, side to side;
 *   - THE FILLS colour the first row, and no other (`../detect/header-row.ts`).
 *  Measured on every region of one text column of the fixtures (119 regions, 18/12/2026): this one, 3 boundaries ruled
 *  of 3. Refused: 10-lpc « A1 »–« A8 » (the same fills, 1 or 2 boundaries ruled of 3: a band over open prose, up to a
 *  page long), 06-homes p6 and 38-SOP p3 (every row filled alike), the heading bars (one row). No threshold.
 *  Decides: the condition and the decision of this family. NOT here: the measuring (`../detect/row-ruling.ts`,
 *  `../detect/header-row.ts`), where families apply (`./index.ts`).
 *  Called by: `./index.ts`. */
import type { CaseFamily } from "./index";

export const TITLED_BLOCK: CaseFamily = {
  name: "titled block",
  applies: (facts) =>
    facts.contentColumns === 1 &&
    facts.rows >= 2 &&
    facts.rowsWithText === facts.rows &&
    facts.ruledBoundaries === facts.rows + 1 &&
    facts.titleRowFilled &&
    facts.images === 0,
  decision: "table",
  specimens: [
    {
      file: "pdf/48-Programme-Terminale-Spe-Word2010.pdf",
      page: 13,
      firstColumn: [
        "Thème 3 : Une histoire du vivant",
        "La Terre est habitée par une grande diversité d’êtres vivants. Cette biodiversité est dynamique et issue d’une longue histoire dont l’espèce humaine fait partie. L’évolution constitue un puissant outil de compréhension du monde vivant. Les activités humaines se sont transformées au cours de cette histoire, certaines inventions et découvertes scientifiques ont contribué à l’essor de notre espèce. Les mathématiques permettent de modéliser la dynamique des systèmes vivants afin de décrire leur évolution. La démarche de modélisation mathématique comporte plusieurs",
      ],
      columns: 1,
      date: "2026-12-18",
      why: "published as loose text, where « Thème 1 » and « Thème 2 » are tables",
    },
  ],
};
