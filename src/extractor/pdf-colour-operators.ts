/** The colour operators of a content stream (ISO 32000-2 §8.6.8, table 73), for both colours of the graphics state:
 *  the non-stroking one (`g`, `rg`, `k`, `cs`, `sc`, `scn`) and the stroking one (`G`, `RG`, `K`, `CS`, `SC`, `SCN`).
 *  Decides: the `#rrggbb` each sets, or that it is UNKNOWN (a space we do not convert); the colour space each side is
 *  in, saved by `q` and restored by `Q` (§8.4.2), a form starting from its caller's (§8.10.1); the gradient of a pattern
 *  fill (`pdf-shading-ours.ts`).
 *  Emits `setFillRGBColor` / `setFillColourUnknown` for the fill (read by the text, the tables and the figures) and
 *  `setStrokeRGBColor` / `setStrokeColourUnknown` for the stroke (read by the figures only, 15/12/2026: Word's chart
 *  lines came out grey hairlines, 06 p63).
 *  NOT here: the conversion of the components (`pdf-colour-spaces.ts`, `pdf-colour-ours.ts`), the rest of the stream
 *  (`pdf-ops-ours.ts`). Limit, written: a pattern STROKE is unknown (its gradient is not read). */

import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { formatCmykHex, formatGreyHex, formatRgbHex } from "./pdf-colour-ours";
import { componentsOfSpace, convertColourInSpace, DEVICE_SPACE_COMPONENTS } from "./pdf-colour-spaces";
import { readAxialPattern } from "./pdf-shading-ours";
import { GRAPHICS_STATE_MAX_DEPTH, type PdfOperator } from "./pdf-ops";

/** The colour space of each side, as its number of components when we can convert it (`undefined`: a space we do not
 *  convert, and then `sc`/`SC` stay unknown), with what `q` saved. */
export interface ColourSpaces {
  fill: number | undefined;
  stroke: number | undefined;
  readonly saved: { fill: number | undefined; stroke: number | undefined }[];
}

/** The spaces a stream starts with: a page's are not taken as known (an `sc` before any `cs` stays unknown), a form's
 *  are its caller's. */
export const createColourSpaces = (from?: ColourSpaces): ColourSpaces => ({
  fill: from?.fill,
  stroke: from?.stroke,
  saved: [],
});

/** `q` saves both spaces, `Q` restores them. */
export function trackSavedColourSpaces(spaces: ColourSpaces, op: string): void {
  if (op === "q" && spaces.saved.length < GRAPHICS_STATE_MAX_DEPTH)
    spaces.saved.push({ fill: spaces.fill, stroke: spaces.stroke });
  else if (op === "Q") {
    const saved = spaces.saved.pop();
    if (saved === undefined) return;
    spaces.fill = saved.fill;
    spaces.stroke = saved.stroke;
  }
}

type Side = "fill" | "stroke";

/** Every colour operator, its side, and what it is. `Object.hasOwn` reads it: the operator comes from the FILE. */
const COLOUR_OPERATORS: Readonly<Record<string, { side: Side; kind: "device" | "space" | "colour" }>> = {
  g: { side: "fill", kind: "device" },
  rg: { side: "fill", kind: "device" },
  k: { side: "fill", kind: "device" },
  cs: { side: "fill", kind: "space" },
  sc: { side: "fill", kind: "colour" },
  scn: { side: "fill", kind: "colour" },
  G: { side: "stroke", kind: "device" },
  RG: { side: "stroke", kind: "device" },
  K: { side: "stroke", kind: "device" },
  CS: { side: "stroke", kind: "space" },
  SC: { side: "stroke", kind: "colour" },
  SCN: { side: "stroke", kind: "colour" },
};

/** The device colour operators and their number of operands: a count that does not match sets nothing. */
export const DEVICE_COLOUR_OPERANDS: Readonly<Record<string, number>> = { g: 1, rg: 3, k: 4, G: 1, RG: 3, K: 4 };

/** The operators that emit whatever their operands (`pdf-ops-ours.ts#emitsWhateverTheState`). */
export const SPACE_COLOUR_OPERATORS: ReadonlySet<string> = new Set(["cs", "sc", "scn", "CS", "SC", "SCN"]);

const known = (side: Side, colour: string): PdfOperator => ({
  operator: side === "fill" ? "setFillRGBColor" : "setStrokeRGBColor",
  operands: [colour],
});
const unknown = (side: Side): PdfOperator => ({
  operator: side === "fill" ? "setFillColourUnknown" : "setStrokeColourUnknown",
  operands: null,
});

const readNumber = (value: PdfValue | undefined): number | undefined =>
  value?.kind === "number" ? value.value : undefined;
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** What a stream's colour operators need: its document, its resources, its spaces. */
export interface ColourContext {
  doc: PdfObjectsDocument;
  resources: PdfDictionary | undefined;
  spaces: ColourSpaces;
}

/** One colour operator into `out`; false when `op` is none. A device colour with the wrong number of operands sets
 *  nothing (the colour of before stays); a colour in a space we do not convert, or whose operand count does not match
 *  it, is said UNKNOWN — never the last colour understood. */
export function emitColourOperator(
  context: ColourContext,
  op: string,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): boolean {
  if (!Object.hasOwn(COLOUR_OPERATORS, op)) return false;
  const { side, kind } = COLOUR_OPERATORS[op]!;
  if (kind === "device") {
    const colour = deviceColour(op, operands.map(readNumber));
    if (colour !== undefined) out.push(known(side, colour));
    return true;
  }
  if (kind === "space") {
    context.spaces[side] = countSpaceComponents(context, readName(operands[0]));
    // §8.6.8: setting the space resets the colour to the space's initial value, black for the three device spaces.
    out.push(context.spaces[side] === undefined ? unknown(side) : known(side, "#000000"));
    return true;
  }
  const values = operands.map(readNumber);
  const inSpace = values.every((value): value is number => value !== undefined)
    ? convertColourInSpace(context.spaces[side], values)
    : undefined;
  out.push(inSpace === undefined ? unknown(side) : known(side, inSpace));
  // A fill pattern, named by the last operand (§8.7.3.2): its gradient follows the unknown colour, for the walkers that
  // draw it (`pdf-shading-ours.ts`); every other walker reads the colour as unknown.
  const patternName = op === "scn" ? readName(operands.at(-1)) : undefined;
  const gradient =
    patternName === undefined ? undefined : readAxialPattern(context.doc, context.resources, patternName);
  if (gradient !== undefined) out.push({ operator: "setFillGradient", operands: gradient });
  return true;
}

/** The colour a device operator sets (§8.6.8) as `#rrggbb`, when its operands are the right count of numbers. */
function deviceColour(op: string, numbers: readonly (number | undefined)[]): string | undefined {
  if (numbers.length !== DEVICE_COLOUR_OPERANDS[op] || numbers.some((value) => value === undefined)) return undefined;
  const values = numbers as number[];
  if (values.length === 1) return formatGreyHex(values[0]!);
  if (values.length === 3) return formatRgbHex(values[0]!, values[1]!, values[2]!);
  return formatCmykHex(values[0]!, values[1]!, values[2]!, values[3]!);
}

/** How many components the space `name` has, when we can convert it; `undefined` otherwise.
 *
 * 🔴 WHY: without it a fill painted in a named space (`/Cs1 cs` then `0.65 sc`) kept the LAST colour understood —
 * black, most often — and the two greys of the bands behind a document's headings, the whole signal of its heading
 * levels, were flattened to one black.
 *
 * ⚠️ `/Alternate` IS NOT TRUSTED, on purpose. ISO 32000-1 §8.6.5.5 (Table 66) says `N` is 1, 3 or 4 and matches the
 * profile, and that a reader without colour management falls back on DeviceGray / DeviceRGB / DeviceCMYK according to
 * `N`, with no tint transform. A real file may declare `N = 1` with `/Alternate /DeviceRGB`, so the fallback is read
 * from `N` alone, and the operand COUNT must match it before anything is converted. */
function countSpaceComponents(context: ColourContext, name: string | undefined): number | undefined {
  const direct = name === undefined ? undefined : DEVICE_SPACE_COMPONENTS.get(name);
  if (direct !== undefined || name === undefined) return direct;
  const { doc, resources } = context;
  return componentsOfSpace(doc, doc.resolve(doc.resolveDictionary(resources?.get("ColorSpace"))?.get(name)));
}
