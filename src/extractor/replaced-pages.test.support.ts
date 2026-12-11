/** Some pages read elsewhere, built on the pages door, for the tests of what this package decides then: which pages
 *  are offered (`planPdfReading`) and the document composed with them replaced (`composePdfReading`). One call, no gate.
 *  Called by: the PDF tests that compose a document with replaced pages. */

import type { IRBlock } from "doc-ir";

import type { ReplacementSource } from "./fake-replacement-source.test.support";

import type { ExtractOptions } from "../model/reader-options";
import { copyPdfPages } from "./pdf-page-copy";
import { composePdfReading, extractPdf, planPdfReading, readPdfPages, type PdfReading } from "./pdf-reading";

/** A page text's paragraphs: a blank line is the only break. */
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

/** The reading with some pages replaced by `elsewhere`'s texts: `shouldReplacePages: false` is the reading alone,
 *  `shouldReadAllPages` offers every page. */
export const extractPdfReplacingPages = async (
  bytes: Uint8Array,
  elsewhere: ReplacementSource,
  opts?: ExtractOptions & { shouldReplacePages?: boolean; shouldReadAllPages?: boolean; languages?: string[] },
): Promise<PdfReading> => {
  if (opts?.shouldReplacePages === false) return extractPdf(bytes, opts);
  const reading = await readPdfPages(bytes, opts);
  const plan = planPdfReading(reading, opts?.shouldReadAllPages === true);
  if (plan.toRead.length === 0) return composePdfReading(reading, plan, opts);
  const texts = await elsewhere.readPages(
    { bytes: copyPdfPages(bytes, plan.toRead), mimeType: "application/pdf" },
    opts?.languages ? { languages: opts.languages } : undefined,
  );
  const replaced = new Map(plan.toRead.map((pageIndex, index) => [pageIndex, paragraphsOf(texts[index]?.text ?? "")]));
  return composePdfReading(reading, plan, opts, replaced);
};
