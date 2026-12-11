/** The images' own page verdicts, decided on the page walk of the table detector (`tables/detect/pdf-table-detector.ts`),
 *  which receives them as data through the page assembly (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`). Moved, values
 *  unchanged, from the detector on 11/12/2026 (seal review): whether an image is a scan of the page, and whether it sits
 *  in a line or stands as a block, are the images' calls, not the tables'.
 *  Imports nothing. */

/**
 * Share of the page area that a SINGLE image must cover to count as "the page is a scan".
 *
 * **Starting value to calibrate, NOT a measurement.** The reasoning: an archive scan is drawn edge to edge or with a
 * margin of a few millimetres, so 90 to 100%; a logo, a stamp or a signature weigh a few percent; a generous decorative
 * illustration rarely exceeds 60%.
 *
 * This threshold is NOT the real protection against the false positive — the condition "no visible text on the page" is.
 * An invisible watermark (text rendering mode 3, ISO 32000-1 §9.3.6) laid over a perfectly readable contract satisfies
 * "invisible text exists"; it does not satisfy "all the text is invisible".
 *
 * Known limit: a scan emitted in STRIPS (several images per page) has no single image above the threshold, and is
 * therefore not detected. Handling the union of the areas would require handling overlaps — not done.
 */
export const FULL_PAGE_IMAGE_COVERAGE = 0.8;

/** Beyond this height, expressed in multiples of the page's body text, an image is no longer a marker within a sentence
 *  but a block. Starting value to calibrate, from a single document: legend badges at 1.03 times the body, a signature
 *  image at 6.5. */
export const INLINE_IMAGE_MAX_HEIGHT_RATIO = 2;
