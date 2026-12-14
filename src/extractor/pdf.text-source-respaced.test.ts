/**
 * The text source a conservation check reads carries the runs AS THE READER REPAIRED THEM (12/12/2026). A run read
 * « p e u t ê t r e » that the letter-spacing module takes back as « peut être » (`letter-spacing/`) used to reach the
 * check with its spaces: the app's glued-word repair then put them back on the published page (sd-3764044 p2, published
 * « p e ut êtr e » by 7.31.0 while the reader said « peut être »). The repair moves spaces only, never a letter (both
 * readings must hold the same letters), so the check loses nothing it could see.
 */
import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import { extractPdf } from "./pdf";

/** One line of 10.6 pt Helvetica, its 15 words drawn letter by letter, the two words the test reads tracked 0.15 em
 *  between their letters; built with a PDF writer, then frozen (14/12/2026). */
const trackedLine = (): Uint8Array => builtPdf("pdf.text-source-respaced", "two tracked words in a line");

describe("extractPdf: the conservation source holds the repaired text", () => {
  it("a tracked word reaches the check as one word, as it is published", async () => {
    const result = await extractPdf(trackedLine());
    const published = JSON.stringify(result.pages[0]);
    // The fixture exercises the repair: published whole (failure value of the source: « p e u t ê t r e »).
    expect(published).toContain("rendue peut être fixé");
    const sourceText = result.textSource.runs[0]!.map((run) => run.text).join(" ");
    expect(sourceText).toContain("peut être");
    expect(sourceText).not.toContain("p e u t");
  });
});
