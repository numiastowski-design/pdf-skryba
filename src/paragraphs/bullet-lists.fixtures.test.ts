/** The bulleted lists of the review of 16/12/2026, replayed on their real pages (`../lists/bullet-runs.ts`): every item a
 *  page draws with one marker becomes a list item, at its depth, and no paragraph keeps a list's marker as a character.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

/** Each paragraph of a page with its list depth: 0 outside any list, 1 in a list, 2 in a list inside an item… */
const depthsOf = (blocks: readonly IRBlock[], depth = 0): { text: string; depth: number }[] =>
  blocks.flatMap((block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      return [
        {
          text: block.inlines
            .map((inline) => inline.text)
            .join("")
            .replace(/\s+/gu, " ")
            .trim(),
          depth,
        },
      ];
    if (block.kind === "list") return block.items.flatMap((item) => depthsOf(item, depth + 1));
    return [];
  });

type Extraction = Awaited<ReturnType<typeof extractPdf>>;
const read = new Map<string, Promise<Extraction>>();
/** One extraction per file for the whole test file, up to the last page a specimen asks of it. */
const extracted = (file: string): Promise<Extraction> => {
  let found = read.get(file);
  if (found === undefined) {
    const lastPage = Math.max(
      ...SPECIMENS.filter((specimen) => specimen.file === file).map((specimen) => specimen.page),
    );
    found = extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), "en", { firstPages: lastPage });
    read.set(file, found);
  }
  return found;
};

const pageOf = async (file: string, page: number): Promise<{ text: string; depth: number }[]> =>
  depthsOf((await extracted(file)).pages[page - 1] ?? []);

/** A paragraph opening on a list marker set apart: the marker kept as a character. */
const LITERAL_MARKER = /^[•▪➢−–o] /u;

interface Specimen {
  file: string;
  page: number;
  /** A paragraph's whole text (spaces folded), and the list depth it must sit at: exactly one paragraph matches. */
  items: readonly [RegExp, number][];
  why: string;
}

const SPECIMENS: readonly Specimen[] = [
  {
    file: "docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf",
    page: 8,
    items: [
      [
        /^Meilleure reddition de comptes grâce à une plus grande transparence de ses décisions et de ses processus décisionnels, laquelle constitue un des principaux piliers de son architecture d’alignement/u,
        1,
      ],
      [/^Optimisation de la valeur/u, 1],
      [/^Collecte plus facile/u, 1],
      [/^Désigne le cadre supérieur/u, 1],
      [/^Approuve le Plan/u, 1],
    ],
    why: "items 1 and 4 cut into blocks of their own (marker kept), items 2 and 3 a list; « o » items as paragraphs",
  },
  {
    file: "docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf",
    page: 9,
    items: [
      [/^Élabore une ébauche/u, 1],
      [/^S’assure que toutes les exigences/u, 1],
    ],
    why: "two « o » items glued into one paragraph",
  },
  {
    file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
    page: 61,
    items: [
      [/^Cinq petits services de police ruraux .* 14 services de police ont indiqué .*blanche\.$/u, 1],
      [/^La plupart des incidents signalés/u, 1],
    ],
    why: "a wrapped line opening on « 14 » cut the item, the run broke in two",
  },
  {
    file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
    page: 54,
    items: [[/^Moins de 12 ans/u, 1]],
    why: "the first item of a list the page cuts, alone at the foot of the page",
  },
  {
    file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
    page: 84,
    items: [
      [/^Les armes aérosols/u, 1],
      [/^Les matraques/u, 1],
      [/^L’application douce/u, 2],
    ],
    why: "« o » items as paragraphs and their « ▪ » items as a flat list",
  },
  {
    file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
    page: 74,
    items: [
      [/^Besoin d’agir immédiatement/u, 1],
      [/^Menace imminente/u, 1],
    ],
    why: "one item's first word 3.4 pt right of the others' threw the four items back to paragraphs",
  },
  {
    file: "docx-heading-reel/23-inca-methodologie-donnees-cancerologie-10.2025-Word.pdf",
    page: 10,
    items: [
      [/^Des informations relatives aux journées de présence en hospitalisation SSR/u, 1],
      [/^Des informations relatives aux personnes/u, 1],
    ],
    why: "an indented « NB : » under the last item, read in a run of letters, threw both items back to paragraphs",
  },
  {
    file: "docx-heading-reel/11-pmogo-cra-2015-Word.pdf",
    page: 19,
    items: [
      [/^Définir la méthode/u, 1],
      [
        /^Passer en revue l’orientation de Bibliothèque et Archives Canada \(BAC\) quant au fait de lever les restrictions/u,
        1,
      ],
    ],
    why: "« ➢ » items published as paragraphs, the last one cut in two",
  },
  {
    file: "docx-heading-reel/25-13-nsi-normene1921247a-Word.pdf",
    page: 1,
    items: [
      [/^les données/u, 1],
      [/^analyser et modéliser/u, 1],
      [/^décomposer un problème/u, 1],
    ],
    why: "« − » items set a tab from their text published as paragraphs, two of them glued",
  },
  {
    file: "docx-reel/02-jvmalin-guide-api-Word.pdf",
    page: 15,
    items: [[/^Ce webservice permet d‘afficher la liste des perturbations\. Une perturbation peut impacter :$/u, 0]],
    why: "the first bullet glued to the paragraph before it",
  },
];

describe("a list the page draws is a list: every item, at its depth (review of 16/12/2026)", () => {
  for (const specimen of SPECIMENS)
    it(`${specimen.file} page ${String(specimen.page)}: ${specimen.why}`, async () => {
      const paragraphs = await pageOf(specimen.file, specimen.page);
      // FAILS WITH (16/12/2026), all eight specimens: « AssertionError: <first pattern> at depth <n> in [… », the item
      // read at depth 0 with its marker kept as a character, or glued to its neighbour (02-jvmalin: the depth-0
      // paragraph pattern, the bullet glued to it). Added the same evening, red the same way: 14-policing p74 and
      // 23-inca p10 (« ^Des informations relatives aux journées … at depth 1 in [… »).
      for (const [start, depth] of specimen.items)
        expect(
          paragraphs.filter((paragraph) => start.test(paragraph.text) && paragraph.depth === depth),
          `${start.source} at depth ${String(depth)} in ${JSON.stringify(paragraphs)}`,
        ).toHaveLength(1);
      expect(paragraphs.filter((paragraph) => LITERAL_MARKER.test(paragraph.text))).toEqual([]);
    }, 180_000);
});
