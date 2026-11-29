/** Whether a PDF font is bold, read from what the font object declares, then from its name.
 *  NOT here: reading the font dictionary (`pdf-font-objects.ts`), and what boldness is then used for — the `strong` mark
 *  of the paragraph pieces (`extractor/pdf-paragraphs.ts`).
 *
 *  THREE OUTCOMES, BECAUSE THERE ARE THREE STATES OF KNOWLEDGE:
 *   - `bold`    — a reading ruled FOR.
 *   - `normal`  — a reading ruled AGAINST (`pdf-font-objects.ts#classifyFontWeight`: a `/FontWeight` below 600, or one of the
 *                 standard 14 fonts with no weight in its name).
 *   - `unknown` — nobody ruled. This is not "not bold": it is ignorance, named so that another reading can fill it.
 *
 *  `unknown` does not enter the set of bold positions, so in output it behaves like `normal` today. It is not redundant:
 *  a third reading runs in parallel — the stroke-based fake bold (text rendering modes 2 and 6, ISO 32000-1 §9.3.6),
 *  which `extractPdf` pairs under `strokedAt` — and it can still declare an `unknown` position bold. The readings are
 *  combined, never arbitrated.
 *
 *  THE NAME RULE IS RELIABLE WHEN IT SAYS YES and mute when it says no: a font can be bold without saying so
 *  (`Arial-Black`, `Foo-Heavy`, a subset named `AAAAAA+F1`). Hence the asymmetry — a name that does not match yields
 *  `unknown`, never `normal`. The rule is a starting value: it is to be measured against real documents, side by side
 *  with the declared weight and the stroked fake bold, before its shape is frozen. */

/** The three states of knowledge about the weight of a font. */
export type FontWeight = "bold" | "normal" | "unknown";

/**
 * "Bold by name": `bold` anywhere in the font's name, case ignored. Narrower than the name rule of
 * `pdf-font-objects.ts#classifyFontWeight`, which also reads `Black` and `Heavy`.
 *
 * It catches `Bold`, `SemiBold`, `DemiBold`, `ExtraBold` — all the weights built on the word. It misses `Black`, `Heavy`,
 * and any mute name.
 */
const BOLD_NAME_PATTERN = /bold/i;

/** What this module needs to read about a font object (the one from our reader, `pdf-font-objects.ts`). The shape
 *  is deliberately minimal and everything in it is optional. Describing less means depending on less. */
export interface FontWeightSource {
  name?: unknown;
  bold?: unknown;
  missingFile?: unknown;
}

/**
 * The weight of a font, read in order: what the font object asserts, then what
 * the name says, then abstention.
 */
export function readFontWeight(font: FontWeightSource | undefined): FontWeight {
  // The font object has ruled: its answer is authoritative in BOTH directions.
  if (font?.bold === true) return "bold";
  if (font?.bold === false) return "normal";

  // The object asserted nothing: the name is read.
  const name = font?.name;
  if (typeof name === "string" && BOLD_NAME_PATTERN.test(name)) return "bold";

  // Nobody ruled. See the header: this is not "not bold".
  return "unknown";
}
