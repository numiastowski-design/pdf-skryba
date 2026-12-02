/** A minimal AI reading built on the pages door, for the tests of what this package still decides when pages are read
 *  elsewhere: which pages a reader is asked for (`planPdfReading`) and the document composed with them
 *  (`composePdfReading`). One batch, no confidence gate: the batches, the gates and the errors of a real AI reading are
 *  the `pdf-vision` library's, and tested there.
 *  Called by: the PDF tests that compose a document after an AI reading. */

import type { IRBlock, PageTextReader } from "doc-ir";

import type { ExtractOptions } from "../lib/reader-options";
import { copyPdfPages } from "./pdf-page-copy";
import { composePdfReading, extractPdf, planPdfReading, readPdfPages, type PdfReading } from "./pdf-reading";

/** A transcription's paragraphs: a blank line is the only break a transcription keeps (as `pdf-vision` reads them). */
const paragraphsOf = (text: string): IRBlock[] =>
  text
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .join(" "),
    )
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => ({ kind: "paragraph" as const, inlines: [{ text: paragraph }] }));

/** The reading with an AI reader, as the package did before 3.0.0: `canUseOcr: false` is the reading without any AI,
 *  `shouldReadAllPages` asks every page. */
export const extractPdfWithVision = async (
  bytes: Uint8Array,
  vision: PageTextReader,
  opts?: ExtractOptions & { canUseOcr?: boolean; shouldReadAllPages?: boolean; languages?: string[] },
): Promise<PdfReading> => {
  if (opts?.canUseOcr === false) return extractPdf(bytes, opts);
  const reading = await readPdfPages(bytes, opts);
  const plan = planPdfReading(reading, opts?.shouldReadAllPages === true);
  if (plan.toRead.length === 0) return composePdfReading(reading, plan, opts);
  const texts = await vision.readPages(
    { bytes: copyPdfPages(bytes, plan.toRead), mimeType: "application/pdf" },
    opts?.languages ? { languages: opts.languages } : undefined,
  );
  const replaced = new Map(plan.toRead.map((pageIndex, index) => [pageIndex, paragraphsOf(texts[index]?.text ?? "")]));
  return composePdfReading(reading, plan, opts, replaced);
};
