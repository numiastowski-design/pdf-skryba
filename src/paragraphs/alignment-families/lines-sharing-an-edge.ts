/** FAMILY « LINES SHARING AN EDGE »: a left-set paragraph whose lines fill most of a wide container sits near its
 *  centre, so each line, read alone, came out centred (55-PA p3: « the unauthorized use … » 72 → 530.7, then 72 → 526.6,
 *  in a container 30.8 → 580.9). Two consecutive lines of a centred block are centred ON EACH OTHER: their centres agree
 *  better than both their left edges and their right edges (`../pdf-line-breaks.ts#isCentredPair`). Lines of a right-set
 *  block agree on their right edges better than on both their left edges and their centres. One pair that fails refuses
 *  the alignment to the whole block; justified prose, sharing both edges, is never centred. A block of one line is none
 *  of this family's business.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { HorizontalSpan } from "../alignment";
import { isCentredPair } from "../pdf-line-breaks";
import type { AlignmentFamily } from "./index";

/** Two lines set right on each other: their right edges agree better than their left edges and their centres. */
const isRightSetPair = (line: HorizontalSpan, next: HorizontalSpan): boolean => {
  const right = Math.abs(line.right - next.right);
  return (
    right < Math.abs(line.left - next.left) && right < Math.abs((line.left + line.right - next.left - next.right) / 2)
  );
};

export const LINES_SHARING_AN_EDGE: AlignmentFamily = {
  name: "lines sharing an edge",
  refuses: ["center", "right"],
  applies: ({ lines }, alignment) => {
    const agree = alignment === "center" ? isCentredPair : isRightSetPair;
    return lines.slice(1).some((next, index) => !agree(lines[index]!, next));
  },
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 3,
      // Since 17/12/2026 the lines are read as the paragraphs they belong to (`../break-families/` « paragraph narrower
      // than its segment »): the specimen selects those paragraphs.
      selects: /^(The Privacy Act \(PA\) protects|Section 72 of the PA requires)/u,
      align: "left",
      date: "2026-12-15",
      why: "two left-set lines of prose, each near the container's centre, read as centred",
    },
    {
      file: "diagrammes-reel/05-libya-qatar-org-structure-Word.pdf",
      page: 1,
      selects: /^Faculty of Economics and .*Turkey$/u,
      align: "center",
      date: "2026-12-15",
      why: "two lines centred on each other: the block stays centred",
    },
  ],
};
