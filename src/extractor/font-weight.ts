/** Whether a PDF font is bold: the ONE rule, read from what the font's descriptor declares, then from its name.
 *  NOT here: reading the font dictionary (`pdf-font-objects.ts`, the only caller), and what boldness is then used for —
 *  the `strong` mark of the paragraph pieces (`paragraphs/pdf-paragraphs.ts`).
 *
 *  THREE OUTCOMES, BECAUSE THERE ARE THREE STATES OF KNOWLEDGE:
 *   - `bold`    — a reading ruled FOR.
 *   - `normal`  — a reading ruled AGAINST: a `/FontWeight` below 600, or one of the standard 14 fonts with no weight in
 *                 its name.
 *   - `unknown` — nobody ruled. This is not "not bold": it is ignorance, named so that another reading can fill it.
 *
 *  `unknown` does not enter the set of bold positions, so in output it behaves like `normal` today. It is not redundant:
 *  a third reading runs in parallel — the stroke-based fake bold (text rendering modes 2 and 6, ISO 32000-1 §9.3.6),
 *  which `extractPdf` pairs under `strokedAt` — and it can still declare an `unknown` position bold. The readings are
 *  combined, never arbitrated.
 *
 *  THE NAME RULE IS RELIABLE WHEN IT SAYS YES and mute when it says no: a font can be bold without saying so (a subset
 *  named `AAAAAA+F1`). Hence the asymmetry — a name that does not match yields `unknown`, never `normal`, except for a
 *  base font. Until 29/11/2026 a second, narrower rule (`/bold/i` alone) lived here; the product owner kept the broader
 *  one as the only rule. */

import { standardFontOf } from "./pdf-fonts/names";

/** The three states of knowledge about the weight of a font. */
export type FontWeight = "bold" | "normal" | "unknown";

/** The weight of a font. Order: the descriptor's `/FontWeight` (ISO 32000-1 Table 122, 100 to 900; from 600, bold),
 *  then the `/BaseFont` name (Bold, Black, Heavy, Demi — `SemiBold`, `ExtraBold` included; Demi since 06/12/2026, the
 *  newspaper `sd-2479793` p1 caption in `FranklinGothic-Demi`) when the descriptor says nothing.
 *  Bit 19 of `/Flags` (ForceBold) does NOT count: the standard reserves it for rendering small sizes, and forbids using
 *  it to fix the weight (Table 331). A mute name gives "unknown", not "normal". */
export function classifyFontWeight(weightValue: number | undefined, name: string | undefined): FontWeight {
  if (weightValue !== undefined && Number.isFinite(weightValue) && weightValue >= 100 && weightValue <= 900) {
    return weightValue >= 600 ? "bold" : "normal";
  }
  if (name === undefined) return "unknown";
  if (/bold|black|heavy|demi/iu.test(name)) return "bold";
  // A base font (the fourteen of the standard, Table 9) with no "Bold" in its name is regular: that is a fact,
  // not an absence of answer. Any other font with a mute name stays "unknown".
  return standardFontOf(name) !== undefined ? "normal" : "unknown";
}
