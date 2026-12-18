/** The conservation source of a PDF: what the reader hands back so that a caller can check that no word of the
 *  document was lost on the way to the published page.
 *  It has its own file so that naming it pulls in no type of the declared formats (docx, xlsx, zip): the published
 *  package must not carry declarations of readers it does not contain. */

import type { ConservationRun } from "doc-ir";

/** One piece of a page's text, in content stream order: the unit of the second, letter-level reading of the
 *  conservation check. */
export interface ReferenceTextRun {
  text: string;
  /** Marked content tagged `/Artifact` (ISO 32000-1 §14.8.2.2): its letters are counted, but it has no place in the
   *  reading order. */
  isArtifact?: boolean;
  /** Vertical centre (`y + height / 2`, y going up): what decides whether a line belongs to a table band or to the
   *  prose. */
  verticalCentre?: number;
  /** Marked-content identifier (MCID, ISO 32000-1 §14.7.4.2), to sort a page published in the structure tree's order. */
  markedContentId?: string;
  /** Rotated text: a pool of letters the page may publish, outside the upright count and the order; counted apart when
   *  it is not published. */
  isRotated?: boolean;
  /** Invisible text (text rendering mode 3, ISO 32000-1 §9.3.6, or a hidden optional content layer): left out of the
   *  reference. The reader already filters such runs out, so it never sets this. */
  isHidden?: boolean;
  /** Marked content under a `Note` structure element (a footnote): read at the end of the page when it sits below
   *  everything else. It moves the reference order only, never the counts. */
  isInNote?: true;
}

/** The shape the PDF reader's second reading produces, beside the shape the declared formats produce. A PDF keeps a
 *  geometry-based shape because it declares no reading order of its own. */
export interface PdfConservationSource {
  /** Each page's runs, their spaces as the reader repaired them (a letter-spaced « p e ut » reads « peut », since
   *  4.10.3): the check never puts back a space the reader took out. Their letters are the drawn ones.
   *  A raised run inside a word (« m³/an ») stands on its word's baseline (`superscript/text-source.ts`). */
  runs: readonly (readonly ConservationRun[])[];
  /** What the reader dropped on purpose: the repaintings of one mark, the text outside the trim, a table withheld, and the
   *  « o » a list takes out of its item (`lists/bullet-runs.ts#isLetterMarker`). */
  deliberateRemovals: readonly string[];
  /** 0-based pages whose text is not document text the check can trust: scanned pages, invisible OCR layers. */
  excludedPages: ReadonlySet<number>;
  /** Present for a PDF published as one tab per page: the removals by page, so that each tab is checked against its
   *  own page alone. Absent: the whole document is checked at once. */
  deliberateRemovalsByPage?: readonly (readonly string[])[] | undefined;
  /** The second, letter-level reading: it runs beside the word verdict and decides nothing. */
  letterReading?:
    | {
        pages: readonly (readonly ReferenceTextRun[])[];
        structureOrderByPage?: ReadonlyMap<number, readonly string[]>;
        singleReadingPages?: ReadonlySet<number>;
        tableBandsByPage?: ReadonlyMap<number, readonly { top: number; bottom: number }[]>;
      }
    | undefined;
}
