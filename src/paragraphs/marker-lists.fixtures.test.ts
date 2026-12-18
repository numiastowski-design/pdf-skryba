/** The lists of the owner's review of 17/12/2026 (lot 424), replayed on their real pages: items a page opens with a dash,
 *  a « ⮚ », a « · », a bullet whose wrapped lines drift a few points, or a number going on from the page before, are list
 *  items, and no paragraph keeps the marker as a character. Page flow and table cells alike.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

interface Piece {
  text: string;
  depth: number;
  /** The first number of the ordered list the paragraph opens an item of. */
  start?: number;
}

const textOf = (block: IRBlock & { inlines: readonly { text?: string }[] }): string =>
  block.inlines
    .map((inline) => inline.text ?? "")
    .join("")
    .replace(/\s+/gu, " ")
    .trim();

/** Each paragraph of a page with its list depth (0 outside any list), table cells included. */
const piecesOf = (blocks: readonly IRBlock[], depth = 0): Piece[] =>
  blocks.flatMap((block): Piece[] => {
    if (block.kind === "paragraph" || block.kind === "heading") return [{ text: textOf(block), depth }];
    if (block.kind === "list")
      return block.items.flatMap((item, k) =>
        piecesOf(item, depth + 1).map((piece, j) =>
          block.ordered && j === 0 ? { ...piece, start: (block.start ?? 1) + k } : piece,
        ),
      );
    if (block.kind === "table")
      return block.rows.flatMap((row) => row.cells.flatMap((cell) => piecesOf(cell.blocks, depth)));
    return [];
  });

type Extraction = Awaited<ReturnType<typeof extractPdf>>;
const read = new Map<string, Promise<Extraction>>();
const extracted = (file: string): Promise<Extraction> => {
  let found = read.get(file);
  if (found === undefined) {
    const lastPage = Math.max(...SPECIMENS.filter((specimen) => specimen.file === file).map((s) => s.page));
    found = extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), "fr", { firstPages: lastPage });
    read.set(file, found);
  }
  return found;
};

/** A paragraph opening on a list marker set apart: the marker kept as a character. */
const LITERAL_MARKER = /^[•▪➢⮚·−–-] /u;

interface Specimen {
  file: string;
  page: number;
  /** A paragraph's whole text (spaces folded), the list depth it must sit at, and how many paragraphs match (1 when
   *  absent). */
  items: readonly (readonly [RegExp, number] | readonly [RegExp, number, number])[];
  /** The number an ordered item must carry, by the start of its text. */
  numbers?: readonly (readonly [RegExp, number])[];
  why: string;
}

const SPECIMENS: readonly Specimen[] = [
  {
    file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
    page: 7,
    items: [
      [/^sur la Courbe de Taux de Swap Euribor/u, 1],
      [/^sur une combinaison des Courbes de Taux de Swap .* Livret A ou LEP\.$/u, 1],
    ],
    why: "dashed items typed in their text, kept as paragraphs opening on « - »",
  },
  {
    file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
    page: 8,
    items: [
      [/^soit par courrier/u, 1],
      [/^que l'autorisation de prélèvement/u, 1],
      [/^que l’Emprunteur produise au Prêteur/u, 1],
    ],
    why: "dashed items, a dash set a space from its text, kept as paragraphs",
  },
  {
    file: "pdf/48-Programme-Terminale-Spe-Word2010.pdf",
    page: 5,
    items: [
      [/^Les enjeux du réchauffement climatique global\.$/u, 1],
      [/^Un enjeu mondial : l’océan\.$/u, 1],
    ],
    why: "dashed items inside a table cell, published as lines of one paragraph",
  },
  {
    file: "pdf/48-Programme-Terminale-Spe-Word2010.pdf",
    page: 10,
    items: [
      [/^Les enjeux de l’utilisation de l’énergie nucléaire : de la fission à la fusion contrôlée\.$/u, 1],
      [/^Les accumulateurs électrochimiques dans la société\.$/u, 1],
    ],
    why: "dashed items in a cell, the last two glued on one line",
  },
  {
    file: "pdf/48-Programme-Terminale-Spe-Word2010.pdf",
    page: 14,
    items: [
      [/^Histoire de l’évolution humaine et découverte de fossiles par les paléontologues\.$/u, 1],
      [/^La théorie de l’évolution et son application dans différents champs\.$/u, 1],
    ],
    why: "dashed items in a cell, the first two glued on one line",
  },
  {
    file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
    page: 7,
    items: [
      [/^Nombres complexes et trigonométrie$/u, 1],
      [/^Contenus$/u, 0, 2],
      [/^Capacités attendues$/u, 0, 2],
      [/^Formules d’addition et de duplication/u, 1],
      [/^Formules d'Euler/u, 1],
      [/^Formule de Moivre/u, 1],
    ],
    why: "a minus sign inside an item (« eiθ − e-iθ ») read as a second bullet threw the run back to paragraphs",
  },
  {
    file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
    page: 6,
    items: [
      [/^Représenter un nombre complexe par un point\. Déterminer l’affixe d'un point\.$/u, 1],
      [/^Démonstrations$/u, 0, 2],
      // FAILS WITH (18/12/2026): AssertionError: ^Contenus$ at depth 0 […] expected length 2, got 0
      // (« Nombres complexes : point de vue algébrique Contenus » at depth 1, its items at depth 2).
      [/^Contenus$/u, 0, 2],
      [/^Capacités attendues$/u, 0, 2],
      [/^Conjugaison\. Propriétés algébriques\.$/u, 1],
      [/^Forme trigonométrique\.$/u, 1],
    ],
    why: "the sub-heading « Démonstrations », left of the item's dash, glued to the item above as its wrap",
  },
  {
    file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
    page: 4,
    items: [[/^Existence d’un schéma de distribution .* Non au sens de l'article L2224-7-1 du CGCT$/u, 1]],
    why: "an item's second line, back at the bullet's x, published as a paragraph between two lists",
  },
  {
    file: "pdf/40-School-Improvement-Planning-Word365.pdf",
    page: 1,
    items: [
      [/^All stakeholders have a common understanding/u, 1],
      [/^Self-evaluation is accurate, rigorous and robust/u, 1],
    ],
    why: "items whose text starts at 86.2 or 89.5 pt and whose wrapped lines stand at 90.0 pt, kept as paragraphs",
  },
  {
    file: "pdf/40-School-Improvement-Planning-Word365.pdf",
    page: 2,
    items: [
      [/^Records progress of an establishment’s annual improvement plan/u, 1],
      [/^Identifies further actions to improve outcomes/u, 1],
    ],
    why: "one item wrapped at 90.0 pt among items wrapped at 86.2 pt threw the run back to paragraphs",
  },
  {
    file: "pdf/sauvages-revus/dgf-587c284cc386.pdf",
    page: 3,
    items: [
      [/^Savoir quels sosies de son adresse existent aujourd'hui/u, 1],
      [/^Faire suspendre les sosies qui servent à une fraude/u, 1],
    ],
    why: "bullets the page paints, in a one-column region read flat: the items came out as lines of one paragraph",
  },
  {
    file: "pdf/sauvages-revus/dgf-587c284cc386.pdf",
    page: 4,
    items: [
      [/^elle existe et a une messagerie active \(MX non nul\)$/u, 1],
      [/^elle a été déposée le 1er janvier 2024 ou après/u, 1],
    ],
    why: "five painted bullets, the items published as lines of one paragraph",
  },
  {
    file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
    page: 12,
    items: [
      [/^Délibération du .* fixant les tarifs du service d'eau potable$/u, 1],
      [/^Délibération du .* fixant \.\.\.$/u, 1, 2],
    ],
    why: "« ⮚ » (Wingdings' arrow-head, read through the N4384 table) unknown to the list rules",
  },
  {
    file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
    page: 16,
    items: [
      [/^Les 30 points d'inventaire des réseaux .* sont acquis\.$/u, 1],
      [/^Les 75 points des autres éléments/u, 1],
    ],
    why: "« · » set a tab from its text, its wrapped lines back at the bullet's x (the body's margin)",
  },
  {
    file: "pdf/38-SOP-Video-Appraisals-Word365.pdf",
    page: 6,
    items: [[/^The appraiser should make written or electronic notes/u, 1]],
    numbers: [
      [/^The appraiser should make written/u, 7],
      [/^Once the meeting has taken place/u, 8],
    ],
    why: "« 7. » alone on its page, the list 5-6 on the page before and 8-11 after a sub-heading",
  },
];

describe("a list the page marks is a list (review of 17/12/2026)", () => {
  for (const specimen of SPECIMENS)
    it(`${specimen.file} page ${String(specimen.page)}: ${specimen.why}`, async () => {
      const pieces = piecesOf((await extracted(specimen.file)).pages[specimen.page - 1] ?? []);
      // FAILS WITH (17/12/2026): see each specimen's `why`.
      for (const [start, depth, count] of specimen.items)
        expect(
          pieces.filter((piece) => start.test(piece.text) && piece.depth === depth),
          `${start.source} at depth ${String(depth)} in ${JSON.stringify(pieces)}`,
        ).toHaveLength(count ?? 1);
      for (const [start, number] of specimen.numbers ?? [])
        expect(pieces.find((piece) => start.test(piece.text))?.start, start.source).toBe(number);
      expect(pieces.filter((piece) => LITERAL_MARKER.test(piece.text))).toEqual([]);
    }, 180_000);
});
