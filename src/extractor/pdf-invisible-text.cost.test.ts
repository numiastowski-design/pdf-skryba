/** 09/10/2026, counter-review of ec5cbf95: the run-to-glyph pairing rescanned every glyph of an origin for every run at that
 *  origin. Measured on a trap page (one rendering-mode-3 run + N one-letter runs at the same origin), extractPdf: N=5 000
 *  4.5 s, 10 000 7.2 s, 20 000 38 s; without the filter 1.0 s at N=20 000.
 *  Run: npx vitest run --project=pdf src/extractor/pdf-invisible-text.cost.test.ts (serial batch: timing bound). */
import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import { extractPdf } from "./pdf";

describe("PDF hidden-text filter: cost bounded on a trap page", () => {
  it("one invisible run and 10 000 visible one-letter runs at the same origin: under 3 s (7.2 s before)", async () => {
    // « Visible paragraph alpha » in Helvetica, then « hiddenrun » in rendering mode 3 at (40, 600), then 10 000 text
    // objects each showing « a » at (40, 500). Built with a PDF writer, then frozen (14/12/2026).
    const bytes = builtPdf("pdf-invisible-text.cost", "one invisible run, 10000 one-letter runs at one origin");
    const t = performance.now();
    await extractPdf(bytes);
    expect(performance.now() - t).toBeLessThan(3000);
  }, 120_000);
});
