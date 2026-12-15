/** The colour spaces whose operands we convert WITHOUT colour management, and the conversion (ISO 32000-1 §8.6.4 device
 *  spaces, §8.6.5.2-3 CIE-based grey and RGB, §8.6.5.5 ICCBased read by its `N`). Read by the operator reader
 *  (`pdf-ops-ours.ts`, `cs` then `sc`/`scn`) and the shading reader (`pdf-shading-ours.ts`, a shading's `/ColorSpace`).
 *  NOT here: the bytes of a colour (`pdf-colour-ours.ts`). */

import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfValue } from "./pdf-objects/objects";
import { formatCmykHex, formatGreyHex, formatRgbHex } from "./pdf-colour-ours";

const readNumber = (value: PdfValue | undefined): number | undefined =>
  value?.kind === "number" ? value.value : undefined;

/** Components of a colour space whose operands we can convert WITHOUT colour management, by its name
 *  (ISO 32000-1 §8.6.4 device spaces, §8.6.5.2-3 CIE-based grey and RGB). Anything else — Lab, Indexed, Separation,
 *  DeviceN, Pattern — stays out: its operands are not colour components we could read. */
export const DEVICE_SPACE_COMPONENTS: ReadonlyMap<string, number> = new Map([
  ["DeviceGray", 1],
  ["CalGray", 1],
  ["DeviceRGB", 3],
  ["CalRGB", 3],
  ["DeviceCMYK", 4],
]);

/** The components of a space written as an ARRAY: `[/ICCBased stream]`, `[/CalGray dict]`, `[/CalRGB dict]`. */
function countArraySpaceComponents(doc: PdfObjectsDocument, items: readonly PdfValue[]): number | undefined {
  const family = doc.resolve(items[0]);
  const cieBased = family?.kind === "name" ? DEVICE_SPACE_COMPONENTS.get(family.value) : undefined;
  if (cieBased !== undefined) return cieBased;
  if (family?.kind !== "name" || family.value !== "ICCBased") return undefined;
  const components = readNumber(doc.resolve(doc.resolveDictionary(items[1])?.get("N")));
  return components === 1 || components === 3 || components === 4 ? components : undefined;
}

/** The components of a colour space VALUE (a name or an array, already resolved), when we can convert it. */
export function componentsOfSpace(doc: PdfObjectsDocument, value: PdfValue | undefined): number | undefined {
  if (value?.kind === "name") return DEVICE_SPACE_COMPONENTS.get(value.value);
  return value?.kind === "array" ? countArraySpaceComponents(doc, value.items) : undefined;
}

/** The `#rrggbb` of `sc`/`scn` operands read in a space of `components` components, or `undefined` when the count does
 *  not match — then the colour stays UNKNOWN rather than being guessed. */
export function convertColourInSpace(components: number | undefined, values: readonly number[]): string | undefined {
  if (components === undefined || values.length !== components) return undefined;
  if (components === 1) return formatGreyHex(values[0]!);
  if (components === 3) return formatRgbHex(values[0]!, values[1]!, values[2]!);
  return formatCmykHex(values[0]!, values[1]!, values[2]!, values[3]!);
}
