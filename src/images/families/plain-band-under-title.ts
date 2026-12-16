/** FAMILY « PLAIN BAND UNDER A TITLE »: a cover drawn as ONE picture over the whole page, plain from one edge because
 *  the page writes its title over that part. Published whole after the title, it leaves a large blank on the page
 *  (`04-nserc` p1: a 1864 x 2412 px picture over 99.5 % of the page, its top 49 % plain white under « NSERC Accessibility
 *  Plan » and « 2023-2025 »). The band is cut away, so the drawing follows the title (the owner's word, 16/12/2026).
 *  The condition, in measured facts; each value a starting value to calibrate:
 *  - the picture covers at least `MIN_COVERAGE` of the page, at most `MAX_COVERAGE`;
 *  - a band plain from an edge (`../cover-crop.ts#plainShareFrom`) is at least `MIN_BAND` of the picture: NSERC's top
 *    band 0.49, its other edges 0.04 to 0.06 (left whole);
 *  - at least one text run lies over the picture, and every one lies inside such a band, within `SLACK_PT`: text over
 *    the drawing itself means the picture is a background, left whole.
 *  Only the bands holding text are cut. A survey of the 194 fixture PDFs (1 479 pages, 16/12/2026, poppler and numpy, the
 *  same thresholds) found the family on NSERC p1 alone, in its two fixtures.
 *  Decides: the condition of this family. NOT here: the measuring, the cut.
 *  Called by: `./index.ts`. */
import {
  COVER_EDGES,
  type CoverEdge,
  type CoverFacts,
  type CoverFamily,
  type CoverPlacementFacts,
  type ShareBox,
} from "./index";

/** Starting value to calibrate: NSERC p1 0.995; the near misses 16-etude p1 and 11-pmogo p1 cover their pages too. */
const MIN_COVERAGE = 0.85;
/** Starting value to calibrate: a picture past this share of the page is a sheet placed far beyond it, never a cover
 *  (review of 16/12/2026: each such placement read the pixels). NSERC p1 0.995. */
const MAX_COVERAGE = 1.5;
/** Starting value to calibrate: NSERC p1's title band 0.49 against its margins, 0.04 to 0.06. */
const MIN_BAND = 0.15;
/** How far a text run may reach out of its band: the rounding of a run's box (its height is its font size). */
const SLACK_PT = 2;

/** Whether `text` lies inside the band plain from `edge`, within the slack. */
function isInside(text: ShareBox, edge: CoverEdge, facts: CoverFacts): boolean {
  const slackX = SLACK_PT / facts.widthPt;
  const slackY = SLACK_PT / facts.heightPt;
  const share = facts.plain[edge];
  switch (edge) {
    case "top":
      return text.bottom <= share + slackY;
    case "bottom":
      return text.top >= 1 - share - slackY;
    case "left":
      return text.right <= share + slackX;
    case "right":
      return text.left >= 1 - share - slackX;
    default: {
      edge satisfies never;
      return false;
    }
  }
}

const considers = (facts: CoverPlacementFacts): boolean =>
  facts.coverage >= MIN_COVERAGE &&
  facts.coverage <= MAX_COVERAGE &&
  facts.texts.length > 0 &&
  facts.widthPt > 0 &&
  facts.heightPt > 0;

function edges(facts: CoverFacts): readonly CoverEdge[] {
  if (!considers(facts)) return [];
  // A picture plain all over is a page's background colour: nothing of it would be left.
  if (COVER_EDGES.some((edge) => facts.plain[edge] >= 1)) return [];
  const bands = COVER_EDGES.filter((edge) => facts.plain[edge] >= MIN_BAND);
  if (!facts.texts.every((text) => bands.some((edge) => isInside(text, edge, facts)))) return [];
  return bands.filter((edge) => facts.texts.some((text) => isInside(text, edge, facts)));
}

export const PLAIN_BAND_UNDER_TITLE: CoverFamily = {
  name: "plain band under a title",
  considers,
  edges,
  specimens: [
    {
      file: "docx-heading-reel/04-nserc-accessibility-plan-2022-english-Word.pdf",
      page: 1,
      width: 1864,
      height: 1228,
      date: "2026-12-16",
      why: "the owner's word of 16/12/2026: the cover's drawing follows its title, no blank between",
    },
    {
      file: "pdf-built/pdf-heading-reel.fixtures/04-nserc-accessibility-plan-2022-english, first 15 pages.pdf",
      page: 1,
      width: 1864,
      height: 1228,
      date: "2026-12-16",
      why: "the same cover, in the first 15 pages of the same document",
    },
  ],
  nearMisses: [
    {
      file: "docx-heading-reel/16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf",
      page: 1,
      width: 1275,
      height: 1547,
      date: "2026-12-16",
      why: "faint grey watermark waves under the title: more than 12/255 off the white, the band is not plain",
    },
    {
      file: "docx-heading-reel/11-pmogo-cra-2015-Word.pdf",
      page: 1,
      width: 1695,
      height: 2193,
      date: "2026-12-16",
      why: "the title over a blue gradient: no plain band",
    },
  ],
};
