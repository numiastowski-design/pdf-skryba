// Reads one page of a PDF for the squared-paper tools (`draw-grid.ts`, `grid-to-storage.ts`): its size and every glyph
// our reader gives, spaces included. Development tools, never published.
import { readFileSync } from "node:fs";

import type { GlyphFragment } from "../src/extractor/glyph-positions";
import { readPdfSource } from "../src/extractor/pdf-source";

/** A Rhodia pad's square: 5 mm, in PDF points. */
export const RHODIA_SQUARE_PT = (5 * 72) / 25.4;

export interface GridPage {
  width: number;
  height: number;
  /** The y of the page's bottom edge (the view may start above 0). */
  bottom: number;
  glyphs: GlyphFragment[];
}

/** The page `pageNumber` (from 1) of a PDF file. */
export async function readGridPage(file: string, pageNumber: number): Promise<GridPage> {
  const pageIndex = pageNumber - 1;
  const source = await readPdfSource(new Uint8Array(readFileSync(file)), {
    firstPages: pageNumber,
    shouldKeepGlyphs: (index) => index === pageIndex,
  });
  const page = source.pages[pageIndex];
  if (page === undefined) throw new Error(`no page ${pageNumber}`);
  return { width: page.width, height: page.height, bottom: page.bottom ?? 0, glyphs: page.glyphs };
}
