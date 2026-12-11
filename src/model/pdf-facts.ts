/** The shape of the facts of one PDF: what a facts card may keep. A shape only, so that every stage can name it.
 *  NOT here: how the facts are read and classified (`extractor/pdf-facts.ts`). */

import type { PdfToolLabel } from "doc-ir/internal";

/** The facts of one PDF. No title, author or date of the file; the Producer/Creator string only as `producer`. */
export interface PdfDocumentFacts {
  pages: number;
  /** What the file WRITES as its producer (its Producer, else its Creator), as written — « Xerox PrimeLink(TM) ». Absent
   *  when it writes none: never a placeholder. The tool LABEL below stays ours. */
  producer?: string;
  /** Files attached to the document, and digital signatures it carries (counted, never read nor verified). Absent at zero. */
  attachedFiles?: number;
  signatures?: number;
  /** 0-based pages with NO text at all (a scan), ascending. */
  scannedPageIndices?: number[];
  /** 0-based pages whose text is an invisible OCR layer under a full-page scan, ascending: digital pages, named for the card. */
  invisibleTextPageIndices?: number[];
  pdfVersion?: string;
  /** Absent when the file names no tool at all (nothing to say); `other` when it names one we do not know. */
  tool?: PdfToolLabel;
  toolVersion?: string;
  /** The file declares a structure that carries content (our reader finds a content leaf on some page). */
  isTagged: boolean;
  isLinearized?: true;
  hasForm?: true;
}
