/**
 * A link is on every word its annotation covers, and only there (owner's review, 17/12/2026): 40-school p4, the entry
 * « Putting Learners at the Centre: … Education - gov.scot (www.gov.scot) » is one link. Word draws its annotation as
 * five overlapping rectangles of one URI and paints each space between two runs as a run of its own
 * (`links/pdf-links.ts`, rule 3, `bridgeAcrossRuns` and `glueAcrossRuns`).
 * This file belongs to the `pdf` batch of `vitest.config.ts`: it reads PDFs with our reader.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

const fixture = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../fixtures/pdf/40-School-Improvement-Planning-Word365.pdf",
);
const URL = "https://www.gov.scot/publications/putting-learners-centre-towards-future-vision-scottish-education/";

describe("40-school p4: a link split into overlapping rectangles is one link on all its words", () => {
  it("« Putting Learners … (www.gov.scot) » is one link, « (www.gov.scot) » included", async () => {
    const { pages } = await extractPdf(new Uint8Array(readFileSync(fixture)), "en", { firstPages: 4 });
    const inlines = JSON.stringify(pages[3]).match(/"inlines":\[[^\]]*Putting[^\]]*\]/u)?.[0] ?? "";
    // FAILS WITH (17/12/2026): expected '"inlines":[{"text":"Putting","href":"…' to contain
    // '{"text":"Putting Learners at the Cent…'
    expect(inlines).toContain(
      JSON.stringify({
        text: "Putting Learners at the Centre: Towards a Future Vision for Scottish Education - gov.scot (www.gov.scot)",
        href: URL,
      }),
    );
    // The « ) » of « (LfS) » and of « (education.gov.scot) » is a run of its own at the end of its line
    // (`links/pdf-links.ts#glueAcrossRuns`).
    const page = JSON.stringify(pages[3]);
    // FAILS WITH (17/12/2026): expected '[{"kind":"paragraph","inlines":[{"tex…' to contain
    // 'learning for sustainability (LfS)","h…'
    expect(page).toContain('learning for sustainability (LfS)","href"');
    expect(page).toContain('National Improvement Hub (education.gov.scot)","href"');
  }, 120_000);
});
