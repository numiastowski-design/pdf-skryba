/** THE FILL COLOUR OF A GLYPH: the colour operators the glyph walk reads, whether a glyph is filled white (what
 *  `./glyph-positions.ts` hides on the bare page), and the colour a glyph keeps for a figure's labels (a chart's white
 *  labels on a slice, 06 p82, 14/12/2026). Moved out of `./glyph-positions.ts` on 14/12/2026 with the kept colour.
 *  Decides: which rendering modes fill or stroke (ISO 32000-1 Table 106); black and an unknown colour kept as none.
 *  Also: whether an operator sets the fill white (`./pdf-source.ts`, a page worth the hidden-text walk).
 *  NOT here: where a white glyph is seen (`./glyph-shelters.ts`), the graphics state and its stack
 *  (`./glyph-positions.ts`). Called by: `./glyph-positions.ts`, `./pdf-source.ts`. Pure. */

/** What this file reads and writes of the graphics state. */
interface ColourState {
  /** `#rrggbb` lower-case; `undefined` after a colour in a space we do not convert. */
  fillColour: string | undefined;
  textRenderMode: number;
}

const WHITE = "#ffffff";
const BLACK = "#000000";
/** Modes that STROKE the outline (1, 2, 5, 6). The stroke colour is not tracked, so a white fill says nothing about
 *  what is painted: such a glyph is never called white on the bare page. */
const STROKING_MODES: ReadonlySet<number> = new Set([1, 2, 5, 6]);
/** Modes that FILL the glyph (0, 2, 4, 6): their fill colour is the glyph's colour. */
const FILLING_MODES: ReadonlySet<number> = new Set([0, 2, 4, 6]);

/** The fill colour in force (`rg`, `g`, `k`, or a space we do not convert). Returns false for any other operator. */
export function applyFillColourOperator(op: string, args: unknown, state: ColourState): boolean {
  if (op === "setFillRGBColor") {
    const hex: unknown = Array.isArray(args) ? args[0] : args;
    if (typeof hex === "string") state.fillColour = hex.toLowerCase();
    return true;
  }
  if (op === "setFillColourUnknown") {
    state.fillColour = undefined;
    return true;
  }
  return false;
}

/** Is the glyph filled white, and nothing stroked around it? */
export const isFilledWhite = (state: ColourState): boolean =>
  state.fillColour === WHITE && !STROKING_MODES.has(state.textRenderMode);

/** The colour a glyph is filled with, as `GlyphFragment.fillColour` keeps it: nothing for black or an unknown colour. */
export const glyphColourOf = ({ fillColour, textRenderMode }: ColourState): { fillColour?: string } =>
  fillColour === undefined || fillColour === BLACK || !FILLING_MODES.has(textRenderMode) ? {} : { fillColour };

/** A non-stroking colour set to white. */
export const setsWhiteFill = (op: { operator: string; operands?: unknown }): boolean =>
  op.operator === "setFillRGBColor" &&
  Array.isArray(op.operands) &&
  typeof op.operands[0] === "string" &&
  op.operands[0].toLowerCase() === WHITE;
