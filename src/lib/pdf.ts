/**
 * The published door of the package (`pdf-skryba`): what a third party calls to read a PDF, and nothing more.
 *
 * Why a door and not a folder: the package is an esbuild bundle, so what it contains is what this entry reaches, not
 * where a file sits.
 * The reader-free half (conservation checks, types, bounds) is published apart, as `pdf-skryba/light` (`./pdf-light.ts`);
 * what a reader of scanned pages builds on, as `pdf-skryba/pages` (`./pdf-pages.ts`). No AI reading here: `pdf-vision`.
 */

export { extractPdf, type PdfReading } from "../extractor/pdf-reading";
export type { ExtractOptions } from "./reader-options";
export type { PdfDocumentFacts } from "../extractor/pdf-facts";
export type { PdfTableDetection, PdfTableOrigin } from "../layout/geometry";
/** The language of a document, read from its own text: a PDF carries no declared language. */
export { detectLanguage } from "doc-ir/language";
