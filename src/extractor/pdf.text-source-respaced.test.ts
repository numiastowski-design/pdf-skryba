/**
 * The text source a conservation check reads carries the runs AS THE READER REPAIRED THEM (12/12/2026). A run read
 * « p e u t ê t r e » that the letter-spacing module takes back as « peut être » (`letter-spacing/`) used to reach the
 * check with its spaces: the app's glued-word repair then put them back on the published page (sd-3764044 p2, published
 * « p e ut êtr e » by 7.31.0 while the reader said « peut être »). The repair moves spaces only, never a letter (both
 * readings must hold the same letters), so the check loses nothing it could see.
 * The document is built here: a line whose two words are tracked 0.15 em letter by letter, the others set tight.
 */
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

const SIZE = 10.6;

const trackedLine = async (): Promise<Uint8Array> => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let x = 40;
  const draw = (word: string, letterGapEm: number): void => {
    for (const letter of word) {
      page.drawText(letter, { x, y: 700, size: SIZE, font });
      x += font.widthOfTextAtSize(letter, SIZE) + letterGapEm * SIZE;
    }
    x += 0.45 * SIZE;
  };
  for (const word of "La sentence arbitrale devra être rendue".split(" ")) draw(word, 0);
  draw("peut", 0.15);
  draw("être", 0.15);
  for (const word of "fixé par les parties dans le délai convenu.".split(" ")) draw(word, 0);
  return doc.save();
};

describe("extractPdf: the conservation source holds the repaired text", () => {
  it("a tracked word reaches the check as one word, as it is published", async () => {
    const result = await extractPdf(await trackedLine());
    const published = JSON.stringify(result.pages[0]);
    // The fixture exercises the repair: published whole (failure value of the source: « p e u t ê t r e »).
    expect(published).toContain("rendue peut être fixé");
    const sourceText = result.textSource.runs[0]!.map((run) => run.text).join(" ");
    expect(sourceText).toContain("peut être");
    expect(sourceText).not.toContain("p e u t");
  });
});
