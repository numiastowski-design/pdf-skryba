/** A chart's frame drawn whole in its figure's picture, on a real page (06-sshrcs p63: two Word charts side by side, one
 *  picture). NOT here: the frames on synthetic marks (`figure-frames.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));

const numbersOf = (element: string, names: readonly string[]): number[] =>
  names.map((name) => Number(new RegExp(` ${name}="([-0-9.]+)"`, "u").exec(element)?.[1]));

describe("06-sshrcs p63, « Application and Award Number Trends »: its frame keeps its four sides", async () => {
  const { pages, images } = await extractPdf(
    fixture("docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf"),
    "en",
    { firstPages: 63 },
  );
  const figure = pages[62]!.find((block) => block.kind === "image" && block.ref.mimeType === "image/svg+xml");
  const sha = figure?.kind === "image" ? figure.ref.sha256 : undefined;
  const bytes = [...(images?.values() ?? [])].find((image) => image.sha256 === sha)?.bytes;
  const svg = bytes === undefined ? "" : Buffer.from(bytes).toString("utf8");
  const [, , width, height] = (/viewBox="([^"]+)"/u.exec(svg)?.[1] ?? "").split(" ").map(Number);
  // The chart's frame, black, 0.75 pt: x 309.75 to 546.55, y 516.71 to 729.11 on the page (its bottom 0.65 pt below
  // the left chart's).
  const sides = [...svg.matchAll(/<line [^>]*stroke="#000000"[^>]*\/>/gu)].map((match) =>
    numbersOf(match[0], ["x1", "y1", "x2", "y2", "stroke-width"]),
  );

  it("draws its bottom side", () => {
    // Failure value: no black horizontal at the bottom of the right chart (its frame read from the left chart's right
    // side, its bottom taken from that side's, 517.36: the side at 516.71 had its centre outside the figure).
    const bottoms = sides.filter(([x1, y1, x2, y2]) => y1 === y2 && Math.min(x1!, x2!) > 240 && y1! > 200);
    expect(bottoms).toHaveLength(1);
  });

  it("holds every side whole, half its width included, inside the picture", () => {
    // Failure value: the right side at x = width, half its 0.75 pt cut off (the picture ended on the side's centre).
    const outside = sides.filter(
      ([x1, y1, x2, y2, w]) =>
        Math.min(x1!, x2!) - w! / 2 < 0 ||
        Math.max(x1!, x2!) + w! / 2 > width! ||
        Math.min(y1!, y2!) - w! / 2 < 0 ||
        Math.max(y1!, y2!) + w! / 2 > height!,
    );
    expect(sides.length).toBeGreaterThanOrEqual(8);
    expect(outside).toEqual([]);
  });
});

describe("16-exactitude p6, « Tendances en matière d’exactitude… »: a line chart inside its own frame (16/12/2026)", async () => {
  const { pages } = await extractPdf(
    fixture("docx-heading-reel/16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf"),
    "fr",
    { firstPages: 6 },
  );
  const page = pages[5]!;
  const alts = page.flatMap((block) =>
    block.kind === "image" && block.ref.mimeType === "image/svg+xml" ? [block.alt ?? ""] : [],
  );
  const texts = page.flatMap((block) =>
    block.kind === "paragraph" || block.kind === "heading" ? [block.inlines.map((inline) => inline.text).join("")] : [],
  );

  it("is one picture holding its crowded axis and its upright axis title; the caption stays text", () => {
    // Its category axis, labels 0.3 em apart, read as one stretch of fourteen words (prose), and its axis title is
    // turned. FAILS WITH (16/12/2026): AssertionError: expected [] to have a length of 1 but got +0 (the title a heading,
    // « 100% » … « % Exactitude % Uniformité » loose paragraphs).
    expect(alts).toHaveLength(1);
    expect(alts[0]).toContain("Nov 25-");
    expect(alts[0]).toContain("Résultats des tests (%)");
    expect(texts).not.toContain("100%");
    expect(texts.some((text) => text.startsWith("Figure 1 :"))).toBe(true);
  });
});

describe("18-vie-privee p7, « LPRP »: the chart's white area covers the highlight painted under it (16/12/2026)", async () => {
  const { pages, images } = await extractPdf(
    fixture("docx-heading-reel/18-rapport-annuel-vie-privee-2021-2022-Word.pdf"),
    "fr",
    { firstPages: 7 },
  );
  const figure = pages[6]!.find((block) => block.kind === "image" && block.ref.mimeType === "image/svg+xml");
  const sha = figure?.kind === "image" ? figure.ref.sha256 : undefined;
  const bytes = [...(images?.values() ?? [])].find((image) => image.sha256 === sha)?.bytes;
  const svg = bytes === undefined ? "" : Buffer.from(bytes).toString("utf8");

  it("draws the white fill after the yellow one, as the page paints them", () => {
    // Word paints a yellow rectangle (70.82 to 526.89 x 168.26 to 384.31), then the chart's white area over it (70.85 to
    // 526.1 x 168.37 to 384.37): only a 0.8 pt yellow edge shows. A white fill was no mark, so the picture was yellow.
    // FAILS WITH (16/12/2026): AssertionError: expected -1 to be greater than 0
    const yellow = svg.indexOf('fill="#ffff00"');
    expect(yellow).toBeGreaterThan(0);
    expect(svg.indexOf('fill="#ffffff"', yellow)).toBeGreaterThan(0);
  });
});
