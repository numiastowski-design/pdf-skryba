/** A double-struck letter that two readings agree on is published as itself, never as the plain letter (17/12/2026).
 *  `51-Programme-Terminale-Maths-Word2010.pdf` draws ℂ, 𝕌, ℤ, ℕ, ℝ in « Cambria Math »; its `/ToUnicode` says U+2102,
 *  U+1D54C…, and the font program's own cmap maps the same code points to the same glyphs. The reader folded them to
 *  C, U, Z, N, R (the NFKC of the published text): « Ensemble C des nombres complexes », « ℤ² » read « Z2 ». */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";
import { DOUBLE_STRUCK_LETTER } from "./pdf-fonts/families/double-struck-letter";

const here = dirname(fileURLToPath(import.meta.url));
const bytes = new Uint8Array(readFileSync(join(here, "../../fixtures/pdf/51-Programme-Terminale-Maths-Word2010.pdf")));

describe("51-Programme-Terminale-Maths: double-struck letters stay double-struck", () => {
  it("🔴 p5, p6, p8, p9: ℝ ℂ 𝕌 ℤ ℕ are published as drawn", async () => {
    // FAILS WITH (17/12/2026): AssertionError: expected '[{"kind":"image","ref":{"sha256":"cde…' to contain 'calcul dans ℂ'
    const { pages } = await extractPdf(bytes, "fr", { firstPages: 9 });
    const text = (page: number): string => JSON.stringify(pages[page - 1]);
    expect(text(5)).toContain("calcul dans ℂ");
    expect(text(6)).toContain("Ensemble ℂ des nombres complexes");
    expect(text(6)).toContain("Formule du binôme dans ℂ.");
    expect(text(6)).toContain("Stabilité de 𝕌 par produit");
    expect(text(8)).toContain("l’ensemble 𝕌");
    expect(text(9)).toContain("Divisibilité dans ℤ.");
    expect(text(9)).toContain("élément de ℤ par un élément de ℕ*");
    expect(text(9)).not.toMatch(/dans Z\b|de N\*/u);
  }, 120_000);

  it("every specimen of the family is published with its double-struck letters", async () => {
    for (const specimen of DOUBLE_STRUCK_LETTER.specimens) {
      const file = new Uint8Array(readFileSync(join(here, "../../fixtures", specimen.file)));
      const { pages } = await extractPdf(file, "fr", { firstPages: specimen.page });
      expect(JSON.stringify(pages[specimen.page - 1]), `${specimen.file} p${String(specimen.page)}`).toContain(
        specimen.words,
      );
    }
  }, 180_000);
});
