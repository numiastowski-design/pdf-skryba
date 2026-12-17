/** Every specimen of every family (curved ink, chart ink, painted shapes), replayed on its real page: the figure is
 *  still drawn, its words in its picture and out of the text. And the guards the families were born against: a watermark drawn in curves is no figure.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import {
  BAR_FAMILIES,
  CURVE_FAMILIES,
  FRAMED_PICTURE_FAMILIES,
  INK_FAMILIES,
  KEY_FIGURE_FAMILIES,
  LEGEND_FAMILIES,
  PICTURE_FAMILIES,
} from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

type Extraction = Awaited<ReturnType<typeof extractPdf>>;
const read = new Map<string, Promise<Extraction>>();
/** One extraction per file for the whole test file: the 06 report has 140 pages. */
const extracted = (file: string): Promise<Extraction> => {
  let found = read.get(file);
  if (found === undefined) {
    found = extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    read.set(file, found);
  }
  return found;
};

const flat = (text: string): string => text.replace(/\s+/gu, " ").trim();
/** The text of every paragraph and heading of a page, table cells included; the alternative text of every picture we
 *  drew (an SVG: the page's own photographs and logos are not ours). */
const blocksOf = (blocks: readonly IRBlock[]): { texts: string[]; alts: string[] } => {
  const texts: string[] = [];
  const alts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      texts.push(flat(block.inlines.map((inline) => inline.text).join("")));
    if (block.kind === "image" && block.ref.mimeType === "image/svg+xml") alts.push(flat(block.alt ?? ""));
  });
  return { texts, alts };
};

const SSHRC = "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf";

describe("families of figures: each specimen is still drawn", () => {
  for (const family of [
    ...CURVE_FAMILIES,
    ...INK_FAMILIES,
    ...PICTURE_FAMILIES,
    ...KEY_FIGURE_FAMILIES,
    ...BAR_FAMILIES,
    ...LEGEND_FAMILIES,
    ...FRAMED_PICTURE_FAMILIES,
  ])
    for (const specimen of family.specimens)
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)} draws its figure`, async () => {
        const { texts, alts } = blocksOf((await extracted(specimen.file)).pages[specimen.page - 1] ?? []);
        // FAILS WITH (14/12/2026, before the families): « AssertionError: pictures: []: expected false to be true » on 06
        // p82 (the pie's slices were lost curves, refused); on 06 p38 only « Success Rate Trend » was a picture. 06 p63
        // (line on a scale): only the right chart was a picture, « 100% » a paragraph. dgf p2 (rounded bars) and 19-pmogo
        // p9 and p10 (rounded boxes): « pictures: [] », the bars loose text, the diagrams read as tables. 06 p9 (a donut,
        // under the first pie condition): « pictures: [] ». 05-libya p3 and p4
        // (painted shapes, 15/12/2026): « pictures: [] », their words loose paragraphs, their shadows PNGs.
        // 55-PA p19 (legend entry, 17/12/2026): « AssertionError: pictures: []: expected false to be true ». 55-PA p11
        // and p14 (outlined labels, 17/12/2026): no figure on the page, « pictures: [] », its value labels paragraphs.
        // 55-PA p15 and p17 (picture chart in its frame, 17/12/2026): « AssertionError: pictures: []: expected false to be
        // true », the pie a bare picture, its labels and legend paragraphs.
        expect(
          alts.some((alt) => alt.includes(specimen.alt)),
          `pictures: ${JSON.stringify(alts)}`,
        ).toBe(true);
        expect(texts, `blocks: ${JSON.stringify(texts)}`).not.toContain(specimen.gone);
      });
});

describe("families of curved ink: what they must not take (14/12/2026)", () => {
  it("06 p82: the page number stays a paragraph, once, and is no label of the pie", async () => {
    const { texts, alts } = blocksOf((await extracted(SSHRC)).pages[81] ?? []);
    // Failure value: « 82 » among the pie's words (it stood between « No (please explain) » and « 82% » as loose text).
    expect(texts.filter((text) => text === "82")).toHaveLength(1);
    expect(alts.join(" ").split(" ")).not.toContain("82");
  });

  it("06 p82: the pie's picture draws its two slices in their colours, every arc point kept", async () => {
    // FAILS WITH (before the families): « expected [] to have a length of 1 but got +0 », no picture.
    const extraction = await extracted(SSHRC);
    const svgs = (extraction.images ?? [])
      .filter((image) => image.mimeType === "image/svg+xml")
      .map((image) => new TextDecoder().decode(image.bytes))
      .filter((svg) => svg.includes("(please explain)"));
    expect(svgs).toHaveLength(1);
    const paths = [...svgs[0]!.matchAll(/<path d="([^"]*)" fill="(#[0-9a-f]{6})"/gu)].map(
      ([, d, fill]) => `${fill!} ${String(d!.split(/[ML]/u).length - 1)}`,
    );
    // Failure value: no path of these colours (the slices refused, or drawn as their boxes).
    expect(paths).toContain("#91b0d5 35");
    expect(paths).toContain("#a31984 11");
  });

  it("🔴 06 p63: the charts' lines are drawn in their colour and width, never grey hairlines (15/12/2026)", async () => {
    // FAILS WITH (before the stroke was read): « expected [ '#808080 0.75' ] to include '#4472c4 2.25' ».
    const svgs = ((await extracted(SSHRC)).images ?? [])
      .filter((image) => image.mimeType === "image/svg+xml")
      .map((image) => new TextDecoder().decode(image.bytes))
      .filter((svg) => svg.includes("Canada and the Circular"));
    expect(svgs).toHaveLength(1);
    const strokes = new Set(
      [...svgs[0]!.matchAll(/<line [^>]*stroke="(#[0-9a-f]{6})" stroke-width="([0-9.]+)"/gu)].map(
        ([, colour, width]) => `${colour!} ${width!}`,
      ),
    );
    // The success rate and the applications in blue, the awards in orange, 2.25 pt as the page paints them.
    expect([...strokes]).toContain("#4472c4 2.25");
    expect([...strokes]).toContain("#ed7d31 2.25");
  });

  for (const page of [1, 7])
    it(`38-SOP p${String(page)}: the « WITHDRAWN » watermark, drawn in curves, is no figure`, async () => {
      const { texts, alts } = blocksOf(
        (await extracted("pdf/38-SOP-Video-Appraisals-Word365.pdf")).pages[page - 1] ?? [],
      );
      // FAILS WITH (every curved fill drawn, as the prototype of 14/12/2026 did): « expected [ Array(1) ] to deeply
      // equal [] », one picture swallowed the page's text.
      expect(alts).toEqual([]);
      expect(texts.length).toBeGreaterThan(3);
    });

  it("38-SOP p1: the title stays a paragraph", async () => {
    const { texts } = blocksOf((await extracted("pdf/38-SOP-Video-Appraisals-Word365.pdf")).pages[0] ?? []);
    expect(texts.some((text) => text.includes("Responsible Officer’s Standard Operating Procedure"))).toBe(true);
  });
});

describe("painted shapes: drawn once, in their paint (15/12/2026)", () => {
  const LIBYA = "diagrammes-reel/05-libya-qatar-org-structure-Word.pdf";
  const kinds = (blocks: readonly IRBlock[]): string[] => {
    const found: string[] = [];
    walkBlocks(blocks, (block) => {
      if (block.kind === "image") found.push(block.ref.mimeType);
    });
    return found;
  };

  it("05-libya p3: the shadows are drawn inside the figure, not published beside it", async () => {
    // FAILS WITH (before the figure stopped them): ten « image/png » after the SVG, its shadows and glows twice.
    expect(kinds((await extracted(LIBYA)).pages[2] ?? [])).toEqual(["image/svg+xml"]);
  });

  it("05-libya p3: the figure draws its 18 pictures and its gradients", async () => {
    const svgs = ((await extracted(LIBYA)).images ?? [])
      .filter((image) => image.mimeType === "image/svg+xml")
      .map((image) => new TextDecoder().decode(image.bytes))
      .filter((svg) => svg.includes("Organization design and"));
    expect(svgs).toHaveLength(1);
    // Failure values: 0 pictures and 0 gradients when the SVG draws neither (the first version: grey boxes, black arrows).
    expect(svgs[0]!.match(/<image /gu)).toHaveLength(18);
    expect(svgs[0]!.match(/<linearGradient /gu)).toHaveLength(4);
    expect(svgs[0]).toContain('href="data:image/png;base64,');
  });

  it("🔴 05-libya p3: the arrows are black and 2 pt, the boxes' outlines in their colour (grey until 15/12/2026)", async () => {
    const svgs = ((await extracted(LIBYA)).images ?? [])
      .filter((image) => image.mimeType === "image/svg+xml")
      .map((image) => new TextDecoder().decode(image.bytes))
      .filter((svg) => svg.includes("Organization design and"));
    const strokes = [...svgs[0]!.matchAll(/<line [^>]*stroke="(#[0-9a-f]{6})" stroke-width="([0-9.]+)"/gu)].map(
      ([, colour, width]) => `${colour!} ${width!}`,
    );
    // Failure value: every stroke « #808080 0.75 ».
    expect(strokes).toContain("#000000 2");
    expect(strokes).toContain("#4a7ebb 0.75");
    expect(strokes).not.toContain("#808080 0.75");
  });

  it("05-libya p4: the caption half under a shape stays a heading", async () => {
    const { texts } = blocksOf((await extracted(LIBYA)).pages[3] ?? []);
    // Failure value: the caption among the figure's words, gone from the text.
    expect(texts).toContain("Figure 2: Organization Culture");
  });
});

describe("key figures: the block of pictograms and big numbers is one picture (16/12/2026)", () => {
  const summary = (blocks: readonly IRBlock[]): string[] =>
    blocks.map((block) =>
      block.kind === "image"
        ? `image ${block.ref.mimeType} ${flat(block.alt ?? "")}`
        : `${block.kind} ${"inlines" in block ? flat(block.inlines.map((inline) => inline.text).join("")) : ""}`,
    );

  it("06 p10: one picture between the heading and « Committee member surveys: », the paragraph intact", async () => {
    const blocks = summary((await extracted(SSHRC)).pages[9] ?? []);
    // FAILS WITH (16/12/2026, before the family): « AssertionError: expected 'paragraph 352 completed committee' to be
    // 'image image/svg+xml 352 completed com…' »: the two pictograms alone as PNGs, then « member surveys 8 observer
    // reports (from nine », « observers) », « 14 competitions surveyed », « 39.5% response rate » as loose paragraphs.
    // With the family but the blank runs left in the page: « expected 'paragraph Committee Member Surveys an…' », the
    // heading cut in two by the empty paragraphs the spaces became.
    expect(blocks[0]).toBe("paragraph Committee Member Surveys and Observer Reports: Overview and Key Findings");
    expect(blocks[1]).toBe(
      "image image/svg+xml 352 completed committee member surveys 14 competitions surveyed 39.5% response rate " +
        "8 observer reports (from nine observers)",
    );
    expect(blocks[2]).toMatch(
      /^paragraph Committee member surveys: To support continuous improvement, .* \(n = 352; 890 invited, 39\.5% response rate\)\.$/u,
    );
    // Failure values: the pictograms published a second time beside the picture, the scrambled lines kept as text.
    expect(blocks.filter((block) => block.startsWith("image "))).toHaveLength(1);
    expect(blocks).not.toContain("paragraph observers)");
  });

  it("06 p10: the picture draws the two pictograms with their own pixels, and the block's words", async () => {
    const svgs = ((await extracted(SSHRC)).images ?? [])
      .filter((image) => image.mimeType === "image/svg+xml")
      .map((image) => new TextDecoder().decode(image.bytes))
      .filter((svg) => svg.includes(">observers)<"));
    expect(svgs).toHaveLength(1);
    // Failure values: no picture (before the family), or the icons left out (their pixels not read).
    expect(svgs[0]!.match(/<image /gu)).toHaveLength(2);
    expect(svgs[0]!.match(/<text /gu)).toHaveLength(10);
  });
});
