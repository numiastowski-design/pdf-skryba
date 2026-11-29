/** What a caller may set on a reading. Every field is optional: a caller gives some, all or none.
 *  Kept in one place so that the reader (`extractor/pdf-scanned.ts`) and any dispatch built on the published door
 *  cannot drift apart field by field. What each field means belongs to the type it carries (`ReaderLimits`,
 *  `PageLabelOverride` in doc-ir). */

import type { PageLabelOverride } from "doc-ir";
import type { PageLanguage } from "doc-ir";
import type { ReaderLimits } from "doc-ir";

export interface ExtractOptions {
  /** The languages the AI reading of a scanned page may use, when the caller knows them. */
  languages?: string[];
  /** The language of the page's labels, a BCP 47 tag (RFC 5646): French for `fr` (`fr-FR`, `fr_CA`…), English for any
   *  other. It also picks the hyphenation table when the document's own language cannot be told. */
  pageLanguage?: PageLanguage;
  /** `false` forbids the AI reading of a scanned page outright. */
  canUseOcr?: boolean;
  /** With `canUseOcr: false`, a PDF whose every page is scanned comes back as page images instead of being refused
   *  (`SCANNED_PDF_NEEDS_AI_OCR`): only the caller knows whether such a file is acceptable. */
  shouldReturnScansAsImages?: boolean;
  /** Read every page, not only the first ones. */
  shouldReadAllPages?: boolean;
  /** The ceilings the caller moves. */
  limits?: ReaderLimits;
  /** The caller's own wording for the page labels. */
  labels?: PageLabelOverride;
}
