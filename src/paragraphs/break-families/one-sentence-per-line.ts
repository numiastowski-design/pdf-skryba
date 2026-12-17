/** FAMILY « ONE SENTENCE PER LINE »: a file that draws one sentence per line without composing them (20-Sommaire p1,
 *  21-Encadre p1, review of 17/12/2026: every body line a sentence, one pitch, no paragraph space). Its widest line sets the segment's margin, so that line « reaches
 *  the margin » and glues the line under it while every other line stands alone: the body came out grouped at random
 *  (first line alone, the next two glued, the fourth alone).
 *  Two readings must agree:
 *   - the PAIR: the line ends a sentence (`endsSentence`) and the next one opens on a capital;
 *   - the SEGMENT: every long line set above a line of its own left and size ends a sentence and the line under it opens
 *     on a capital, and there are at least `MIN_SENTENCE_LINES` of them. The capital keeps notes out: 06-sshrcs p41
 *     « *The pilot … in these statistics. » then « **Of the 300 experts … were not retained. », two long lines ending a
 *     sentence, the second note going on with « These 52 … » (review of 17/12/2026). Long: the line fills its width
 *     (`../pdf-line-breaks.ts#fillsItsWidth`), so a contents entry or a short title above another is not counted. Composed prose wraps in mid-sentence on most lines; a segment
 *     where no long line does is not composed.
 *  Then each line is its own paragraph, as the lines the page leaves short already are. Without glyph advances (a next
 *  first word of width 0) the family abstains, as the general rule does.
 *  `MIN_SENTENCE_LINES`, starting value to calibrate: the two populations of 17/12/2026 are the uncomposed pages (2 long
 *  lines on 20-Sommaire p1, 5 on 21-Encadre p1, all ending a sentence) and composed prose, where the share of long lines
 *  ending a sentence is far below one; 2 is the least that says « every ».
 *  Written limit: a composed paragraph of three lines whose first two both end a sentence at the line's end, alone in its
 *  segment, is cut into sentences (no word lost).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { Line } from "../../model";
import { endsSentence } from "../../sentences";
import { fillsItsWidth } from "../pdf-line-breaks";
import { SAME_LINE_PT } from "../rules";
import type { BreakFamily } from "./index";

const MIN_SENTENCE_LINES = 2;
/** A line whose first letter is a capital, after an opening quote or bracket. */
const OPENS_CAPITAL = /^\s*(?:[«“"‘(]\s*)?\p{Lu}/u;

/** Every long line of the segment set above a line of its own left and size ends a sentence, the line under it opening
 *  on a capital, and there are enough of them. Read once per segment. */
const verdicts = new WeakMap<readonly Line[], boolean>();
const isSetOneSentencePerLine = (segment: readonly Line[], marginRight: number): boolean => {
  const known = verdicts.get(segment);
  if (known !== undefined) return known;
  let sentences = 0;
  let isComposed = false;
  for (let index = 1; index < segment.length && !isComposed; index++) {
    const upper = segment[index - 1]!;
    const lower = segment[index]!;
    if (Math.abs(upper.left - lower.left) > SAME_LINE_PT || upper.fontSize !== lower.fontSize) continue;
    if (!fillsItsWidth(upper, marginRight)) continue;
    if (endsSentence(upper.text) && OPENS_CAPITAL.test(lower.text)) sentences += 1;
    else isComposed = true;
  }
  const verdict = !isComposed && sentences >= MIN_SENTENCE_LINES;
  verdicts.set(segment, verdict);
  return verdict;
};

export const ONE_SENTENCE_PER_LINE: BreakFamily = {
  name: "one sentence per line",
  breaks: true,
  applies: ({ previous, line, marginRight, segment }) =>
    segment !== undefined &&
    line.firstWordWidth > 0 &&
    endsSentence(previous.text) &&
    OPENS_CAPITAL.test(line.text) &&
    isSetOneSentencePerLine(segment, marginRight),
  specimens: [
    {
      file: "pdf/21-Encadre-Avec-Intitule.pdf",
      page: 1,
      blocks: [
        /^Les demandes traitees progressent sans degradation des delais de reponse\.$/u,
        /^Les effectifs sont restes stables et aucun recrutement n'a ete reporte\.$/u,
      ],
      date: "2026-12-17",
      why: "review of 17/12: body lines grouped at random, the widest line glued to the one under it",
    },
    {
      file: "pdf/20-Sommaire-Puis-Section.pdf",
      page: 1,
      blocks: [/^Il s'applique a tous les sites rattaches au client a la date de signature\.$/u],
      date: "2026-12-17",
      why: "review of 17/12: the second and third body lines glued, the first alone",
    },
  ],
};
