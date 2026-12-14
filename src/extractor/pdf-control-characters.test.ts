/**
 * A control character a font DECLARES never reaches the published text, nor the text the conservation check reads.
 * Decision of 24/11/2026, found by the PDF fuzz (lot 4): a `/ToUnicode` CMap (ISO 32000-1 §9.10.3) mapping a code to
 * « A » + U+0007 published the U+0007, because only a glyph whose WHOLE text is control characters was dropped.
 * Both readings come from the same glyph text (`glyph-positions.ts#readPlacedText`): the published runs and the second
 * reading (`textSource.reference`) must hold the same letters, so the check reports no false loss.
 */
import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import { extractPdf } from "./pdf";

/** A page with « Plain words » in Helvetica, then `<0102> Tj` in a Type1 Helvetica whose `/ToUnicode` CMap maps code 01
 *  to U+0007 alone and code 02 to « A » + U+0007; built with a PDF writer, then frozen (14/12/2026). */
const pdfWithControls = (): Uint8Array => builtPdf("pdf-control-characters", "a control character in a ToUnicode");

const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/u;

describe("a control character declared by a font (decision of 24/11/2026)", () => {
  it("publishes « A », without U+0007, and the conservation source holds the same letters", async () => {
    const result = await extractPdf(pdfWithControls());
    const published = JSON.stringify(result.pages);
    expect(published).toContain('{"text":"A"}');
    const runs = result.textSource.runs.flatMap((page) => page.map((run) => run.text)).join("");
    const cycles = result.textSource.reference?.pages ?? [];
    const reference = cycles.flatMap((page) => page.map((cycle) => cycle.text)).join("");
    expect(runs).not.toMatch(CONTROL);
    expect(reference).not.toMatch(CONTROL);
    expect(reference).toContain("A");
  });
});
