/** A bullet painted in the Wingdings font is read as the character it draws, never as a letter (12/12/2026).
 *  `47-GrandSoissons-Deliberations-2022-PDFium.pdf` writes its ■ and ● bullets in a font named « Wing », through
 *  MacRomanEncoding, as the codes of « n » and « l »: the reader published « n CPLS Complémentaire… » (p4),
 *  « suivante(s) : n Contrat… » (p8), « n Méthode de calcul » (p13) and « l de transformation… » (p15), nine letters
 *  a reader of the page never sees (`doc-ir` `wingdingsFontText`, the table of ISO/IEC JTC1/SC2/WG2 N4384). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const bytes = new Uint8Array(
  readFileSync(join(here, "../../fixtures/pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf")),
);

describe("47-GrandSoissons: the Wingdings bullets are not letters", () => {
  it("🔴 no « n » or « l » stands before the items of pages 4, 8, 13 and 15", async () => {
    const { pages } = await extractPdf(bytes, "fr", { firstPages: 15 });
    const text = (page: number): string => JSON.stringify(pages[page - 1]);
    expect(text(4)).toContain("CPLS Complémentaire au PLS 2021");
    expect(text(4)).not.toMatch(/\bn (CPLS|PLS)\b/);
    expect(text(8)).not.toMatch(/\bn (Contrat|Garantie)/);
    expect(text(13)).not.toMatch(/\bn Méthode/);
    expect(text(15)).not.toMatch(/\bl de (transformation|modification|signature)/);
  }, 60_000);

  it("🔴 p8: the first ◼ item is not glued to the dashed line that announces it (13/12/2026)", async () => {
    // FAILS WITH: one block « - que l’Emprunteur produise … suivante(s) : ◼ Contrat de prêt(s) … ».
    const { pages } = await extractPdf(bytes, "fr", { firstPages: 8 });
    const blocks = pages[7]!.map((block) => JSON.stringify(block));
    expect(blocks.filter((block) => block.includes("suivante(s)") && block.includes("Contrat de prêt"))).toEqual([]);
    expect(blocks.some((block) => block.includes("Contrat de prêt(s) signé"))).toBe(true);
  }, 60_000);

  it("🔴 the bulleted runs of pages 4 and 15 are lists, and no bullet is left in their text", async () => {
    const { pages } = await extractPdf(bytes, "fr", { firstPages: 15 });
    for (const page of [4, 15]) {
      const text = JSON.stringify(pages[page - 1]);
      expect(text).toContain('"kind":"list"');
      expect(text).not.toMatch(/[\u25FC\u25CF\u26AB] (CPLS|PLS|de )/u);
    }
  }, 60_000);
});
