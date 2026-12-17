/** FAMILY « STAT CARDS »: filled panels of one colour, two rows or more of two panels or more, as wide as each other,
 *  whites between them, each opening on a number far larger than the page's body text, then a few words (the key
 *  figures of a report's front page). Read as prose, the panels of a row came out line by line across each other
 *  (dgf-587c284cc386 p1: « grandes entreprises ont au sosies de ce type relevés, dont de ces sosies sont réglés pour »).
 *  The owner, 17/12/2026: one table, a card per cell in reading order, the table marked `cards` (doc-ir).
 *  Decides: the condition of this family, in measured facts. NOT here: the measuring (`../detect/card-panels.ts`), the
 *  grid it becomes (`../detect/card-grids.ts`), the cells' reading (`../render/card-grid.ts`).
 *  Starting values to calibrate, measured on every fixture PDF (17/12/2026, 193 files, 1 354 pages with text): grids
 *  of same-colour fills holding text, two by two or more, 61 with edges grouped within 20 pt, 40 within 2 pt. The
 *  specimen alone opens every panel on a number larger than the body (2.74 times); every other grid opens on body-size
 *  text (at most 1.01 times; three open on a digit, 0.91 to 1.00). Eight other grids are as regular as the cards (edges
 *  within 2 pt, whites of 6 pt and more: 06-sshrc p105, p107, p116, 10-pcoopen p12, 15-guide p4, 19-pmogo p14,
 *  49-GrandSoissons p8, p22): each has text between its panels and opens on body-size text.
 *  Written limit: the panels are read on the page's visible marks, so a page past `MAX_VISIBLE_MARKS` (no marks kept),
 *  and a page whose text reads in bands (`../detect/card-grids.ts`), has no card. */
import type { CardGridFacts } from "../detect/card-panels";

/** Starting value to calibrate (17/12/2026), in points: how far apart the edges a regular grid makes equal may stand (each
 *  panel's width, a column's edges, a row's tops and heights). The specimen's panels agree within 0.9 pt; the other
 *  grids run from 0 (shaded cells of tables, 49-GrandSoissons p8, p12, p22: the number tells them apart, not this) to
 *  4.4 pt (49-GrandSoissons p11) and 11 pt and more. Also the tolerance the panels are grouped by. */
export const CARD_SIZE_TOLERANCE_PT = 2;

/** Starting value to calibrate (17/12/2026), in points: the white between two panels, at least. The other grids leave
 *  0 (touching rows, 06-sshrc p126), 2.8 pt (49-GrandSoissons p14), 5.5 pt (the white lines of its shaded tables, p11,
 *  p12, p24); the specimen's cards 11.2 pt. */
const MIN_GAP_PT = 6;

/** Starting value to calibrate (17/12/2026): the size of a panel's first line, at least, against the page's body size.
 *  The specimen 2.74; every other grid of the corpus at most 1.01 (the panels opening on a number: 1.00, 0.91). */
const MIN_NUMBER_SIZE_RATIO = 1.5;

export interface StatCardsSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  readonly columns: number;
  /** Each card's paragraphs, in reading order: row by row, each from the left. */
  readonly cards: readonly (readonly string[])[];
  readonly date: string;
  readonly why: string;
}

export const STAT_CARDS = {
  name: "stat cards",
  applies: (facts: CardGridFacts): boolean =>
    facts.rows >= 2 &&
    facts.columns >= 2 &&
    facts.spreadPt <= CARD_SIZE_TOLERANCE_PT &&
    facts.columnGapPt >= MIN_GAP_PT &&
    facts.rowGapPt >= MIN_GAP_PT &&
    facts.textOutsidePanels === 0 &&
    facts.opensOnNumber &&
    facts.numberSizeRatio >= MIN_NUMBER_SIZE_RATIO,
  specimens: [
    {
      file: "pdf/sauvages-revus/dgf-587c284cc386.pdf",
      page: 1,
      columns: 3,
      cards: [
        [
          "63 sur 99",
          "grandes entreprises ont au moins un sosie de leur adresse mail, déposé par un tiers depuis 2024, avec une messagerie active",
        ],
        ["244", "sosies de ce type relevés, dont 113 déposés depuis le 1er janvier 2026, soit un tous les 2,7 jours"],
        ["70 %", "de ces sosies sont réglés pour envoyer des mails (enregistrement SPF qui autorise l'envoi)"],
        ["16", "nouveaux sosies avec messagerie apparus dans les 30 derniers jours"],
        [
          "42 sur 63",
          "entreprises touchées protègent pourtant leur vrai domaine au niveau le plus strict (DMARC « reject »)",
        ],
        ["241", "sosies sur 244 n'affichent aucun site : ils ne servent pas de vitrine, seulement de boîte mail"],
      ],
      date: "2026-12-17",
      why: "six grey panels, three by two, read line by line across the panels of a row (owner's review)",
    },
  ] satisfies readonly StatCardsSpecimen[],
};
