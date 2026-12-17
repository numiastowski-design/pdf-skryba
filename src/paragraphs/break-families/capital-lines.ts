/** FAMILY « CAPITAL LINES »: a line set in capitals that stops short, the next line opening on a capital or a figure
 *  (a letterhead, an address: « CAISSE DES DÉPÔTS ET CONSIGNATIONS », « DIRECTION REGIONALE HAUTS-DE-FRANCE »,
 *  « Délégation de AMIENS »). The general rule reads the segment's widest line as its margin: in a block of three such
 *  lines the widest « reaches » it, and the next word of the first did not fit in the 8 pt left (47-GrandSoissons p23,
 *  p25, p27: the three lines published as one paragraph). The owner, 17/12/2026: one line per line.
 *  Two readings must agree: the TEXT (the line holds no small letter, two letters at least, and the next opens on a
 *  capital or a figure: prose going on in a sentence of capitals is rare, and goes on in capitals) and the GEOMETRY
 *  against the document's body text area (`../body-text-area.ts`): the next line's first word would have fitted before
 *  its edge, and the line fills at most `MAX_LINE_SHARE` of the room from its left to that edge. A centred pair is left
 *  to the general rule (a title in capitals wrapped on two centred lines).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { isCentredPair, isDeliberateBreak } from "../pdf-line-breaks";
import type { BreakFamily } from "./index";

/** Starting value to calibrate (17/12/2026). The share of the room, from the line's left to the body text area's
 *  right edge, that a line of capitals fills. Two populations: the letterhead lines of 47 p25, 0.34 and 0.36; titles in
 *  capitals wrapped at their full measure, 0.68 to 0.89 (18-rapport p1, p3, p6, p7; 15-guide p5, p10, p11; 06-sshrcs
 *  p27, 0.71, a document whose landscape pages carry its text area to 734.6 pt). */
const MAX_LINE_SHARE = 0.5;

/** No small letter, two letters at least. */
const isInCapitals = (text: string): boolean => !/\p{Ll}/u.test(text) && (text.match(/\p{Lu}/gu)?.length ?? 0) >= 2;
/** Opens on a capital or a figure. */
const opensOnCapital = (text: string): boolean => /^\s*[\p{Lu}\p{Nd}]/u.test(text);

export const CAPITAL_LINES: BreakFamily = {
  name: "capital lines",
  breaks: true,
  applies: ({ previous, line, bodyTextRight }) =>
    bodyTextRight !== undefined &&
    isInCapitals(previous.text) &&
    opensOnCapital(line.text) &&
    !isCentredPair(previous, line) &&
    previous.right - previous.left <= MAX_LINE_SHARE * (bodyTextRight - previous.left) &&
    isDeliberateBreak(previous, line, bodyTextRight),
  specimens: [
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 25,
      blocks: [/^CAISSE DES DÉPÔTS ET CONSIGNATIONS$/u, /^Délégation de AMIENS$/u],
      date: "2026-12-17",
      why: "the owner: the letterhead's three lines joined, one line per line",
    },
  ],
};
