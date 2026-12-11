/** The columns of every page of a PDF, from its bytes: for tests and drawing tools. Out of the production file on
 *  10/12/2026: it walks the page with the table detector, and that runtime import made a cycle (table detector →
 *  column proof → column zones → table detector).
 *  Called by: `./pdf-page-columns.fixtures.test.ts`. */
import { detectPdfPageSignals } from "../tables";
import { proseColumnRules } from "./column-discriminant";
import { readPdfSource } from "../extractor/pdf-source";
import type { PageColumns } from "./page-columns";
import { pageColumnsOf } from "./pdf-page-columns";

export async function detectPdfPageColumns(bytes: Uint8Array): Promise<PageColumns[]> {
  const source = await readPdfSource(bytes, { shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });
  const signals = await detectPdfPageSignals(bytes, proseColumnRules, source, undefined, true);
  return source.pages.map((page, pageIndex) => pageColumnsOf(page, pageIndex, signals));
}
