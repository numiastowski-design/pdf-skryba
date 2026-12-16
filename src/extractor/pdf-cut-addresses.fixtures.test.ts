/**
 * Addresses broken by the layout, read whole (owner's review of the bench, 16/12/2026; « zero invented word »):
 *  - 12-orn p10, p30, p110, p112: a web address Word broke after one of its hyphens, or between two characters, was
 *    joined to its next line with a space (`cut-words/cut-address.ts`);
 *  - 15-trousse p14: an e-mail address whose two hyphens are set in another font was published as three links with two
 *    plain hyphens (`links/pdf-links.ts#bridgePunctuationRuns`).
 * This file belongs to the `pdf` batch of `vitest.config.ts`: it reads PDFs with our reader.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "./pdf";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/docx-heading-reel");
const pagesOf = async (name: string): Promise<IRBlock[][]> =>
  (await extractPdf(new Uint8Array(readFileSync(join(fixturesDir, name))), "en", { pageLimit: 10_000 })).pages;

describe("an address broken across two lines is read whole", () => {
  it("12-orn p10, p30, p110, p112: no space inside the addresses", async () => {
    const pages = await pagesOf("12-orn_road_net_element_-_user_guide-Word.pdf");
    const textOf = (page: number): string => JSON.stringify(pages[page - 1]);
    // FAILS WITH (16/12/2026): expected '[{"kind":"paragraph","inlines":[{"tex…' not to contain 'c7c7202d- 942d'
    expect(textOf(10)).not.toContain("c7c7202d- 942d");
    expect(textOf(10)).toContain("uuid=c7c7202d-942d-47dc-bb15-259eb71f2551");
    expect(textOf(30)).toContain("uuid=290bfd40-0c8b-46d0-9a6c-0c648d096515");
    expect(textOf(30)).toContain("https://www.ontario.ca/government/go-its-29-ontario-road-network");
    expect(textOf(30)).toContain("c0d1f299-179c-47b2-bcd8-da1ba68a8032.html");
    for (const page of [110, 112]) {
      expect(textOf(page)).not.toContain("- 942d");
      expect(textOf(page)).not.toContain("- 0c8b");
    }
  }, 120_000);

  it("15-trousse p14: the e-mail address is one link, its hyphens included", async () => {
    const pages = await pagesOf("15-2025-12-08-guide-trousse-doutils-de-communication-Word.pdf");
    const block = pages[13]!.find(
      (candidate) => candidate.kind === "paragraph" && JSON.stringify(candidate).includes("SPAC.DGSGCHHubinfo"),
    );
    const inlines = block?.kind === "paragraph" ? block.inlines : [];
    // FAILS WITH (16/12/2026): expected [ { …(2) }, { text: '-' }, …(3) ] to have a length of 1 but got 5
    expect(inlines).toHaveLength(1);
    expect(inlines[0]).toMatchObject({
      text: "SPAC.DGSGCHHubinfo-HCMSBHubinfo.PSPC@tpsgc-pwgsc.gc.ca",
      href: "mailto:SPAC.DGSGCHHubinfo-HCMSBHubinfo.PSPC@tpsgc-pwgsc.gc.ca",
    });
  }, 120_000);
});
