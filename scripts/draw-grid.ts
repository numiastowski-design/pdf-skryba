// Draws one page of a PDF on squared paper, at its own size (1 PDF point = 1 CSS point): every glyph our reader gives,
// in its box, at its font size, over a grid, with the x and y of the page in the margins. A development tool, never
// published; the drawing holds the document's text, so it is written outside the repository.
// Usage: npx tsx scripts/draw-grid.ts <file.pdf> <page, from 1> <out.html> [mm|glyph]
//   mm     squares of 5 mm, a Rhodia pad's (the default);
//   glyph  squares as wide as the median glyph of the page's most used font size: one character a square.
import { readFileSync, writeFileSync } from "node:fs";

import { readPdfSource } from "../src/extractor/pdf-source";

const [file, pageArg, out, mode = "mm"] = process.argv.slice(2);
if (file === undefined || pageArg === undefined || out === undefined) throw new Error("file, page and out are needed");
const pageIndex = Number(pageArg) - 1;

const MM_PT = 72 / 25.4;
const MARGIN_PT = 36;
const RULER_STEP_PT = 50;
const ASCENT_EM = 0.78;
const DESCENT_EM = 0.22;

const source = await readPdfSource(new Uint8Array(readFileSync(file)), {
  firstPages: pageIndex + 1,
  shouldKeepGlyphs: (index) => index === pageIndex,
});
const page = source.pages[pageIndex];
if (page === undefined) throw new Error(`no page ${pageArg}`);
const bottom = page.bottom ?? 0;
const glyphs = page.glyphs.filter((glyph) => !glyph.isSpace && glyph.text.trim() !== "");

/** The most used font size, and the median width of its glyphs. */
function bodyGlyph(): { size: number; width: number } {
  const counts = new Map<number, number>();
  for (const glyph of glyphs) {
    const size = Math.round(glyph.height * 10) / 10;
    counts.set(size, (counts.get(size) ?? 0) + 1);
  }
  const size = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const widths = glyphs
    .filter((glyph) => Math.round(glyph.height * 10) / 10 === size)
    .map((glyph) => glyph.width)
    .sort((a, b) => a - b);
  return { size, width: widths[widths.length >> 1] ?? size / 2 };
}

const body = bodyGlyph();
const square = mode === "glyph" ? body.width : 5 * MM_PT;
const fixed = (value: number): string => value.toFixed(2);
const escaped = (text: string): string =>
  text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;");

/** CSS top of a page y (the PDF's y goes up from the view's bottom). */
const topOf = (y: number): number => page.height - (y - bottom);

const marks: string[] = [];
for (const glyph of glyphs) {
  const size = glyph.height;
  const top = topOf(glyph.y + ASCENT_EM * size);
  const title = `${glyph.text} x ${fixed(glyph.x)} y ${fixed(glyph.y)} w ${fixed(glyph.width)} size ${fixed(size)}`;
  marks.push(
    `<span class="g" title="${escaped(title)}" style="left:${fixed(glyph.x)}pt;top:${fixed(top)}pt;` +
      `width:${fixed(glyph.width)}pt;height:${fixed((ASCENT_EM + DESCENT_EM) * size)}pt;font-size:${fixed(size)}pt;` +
      `line-height:${fixed(size)}pt">${escaped(glyph.text)}</span>`,
  );
}
const rulers: string[] = [];
for (let x = 0; x <= page.width; x += RULER_STEP_PT)
  rulers.push(`<span class="rx" style="left:${x}pt">${x}</span><span class="tx" style="left:${x}pt"></span>`);
for (let y = Math.ceil(bottom / RULER_STEP_PT) * RULER_STEP_PT; y <= bottom + page.height; y += RULER_STEP_PT)
  rulers.push(
    `<span class="ry" style="top:${fixed(topOf(y))}pt">${y}</span><span class="ty" style="top:${fixed(topOf(y))}pt"></span>`,
  );

const legend =
  mode === "glyph"
    ? `squares ${fixed(square)} pt: the median glyph of size ${body.size} pt`
    : `squares 5 mm (${fixed(square)} pt)`;
writeFileSync(
  out,
  `<!DOCTYPE html><html><head><meta charset="utf-8"><title>page ${pageArg}</title><style>
body{margin:0;background:#eee;font-family:Helvetica,Arial,sans-serif}
.sheet{position:relative;margin:${MARGIN_PT}pt;width:${fixed(page.width)}pt;height:${fixed(page.height)}pt;background-color:#fff;
background-image:linear-gradient(to right,#c9b8e6 0.4pt,transparent 0.4pt),linear-gradient(to bottom,#c9b8e6 0.4pt,transparent 0.4pt);
background-size:${fixed(square)}pt ${fixed(square)}pt;outline:0.5pt solid #888}
.g{position:absolute;box-sizing:border-box;border:0.3pt solid rgba(210,0,0,.9);text-align:center;white-space:pre;color:#111}
.rx,.ry{position:absolute;font-size:7pt;color:#555}.rx{top:-12pt;transform:translateX(-50%)}.ry{left:-30pt;transform:translateY(-50%)}
.tx,.ty{position:absolute;background:#555}.tx{top:-3pt;width:0.5pt;height:3pt}.ty{left:-3pt;height:0.5pt;width:3pt}
.legend{position:absolute;top:-28pt;left:0;font-size:8pt;color:#333}
</style></head><body><div class="sheet"><div class="legend">${escaped(file.split(/[\\/]/u).pop() ?? "")} p${pageArg} —
${fixed(page.width)} × ${fixed(page.height)} pt — ${legend} — x and y in PDF points, y up — ${glyphs.length} glyphs</div>
${rulers.join("")}${marks.join("\n")}</div></body></html>`,
);
console.log(`${out}: ${glyphs.length} glyphs, ${legend}`);
