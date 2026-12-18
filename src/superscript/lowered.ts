/** Which run stands as an INDEX under its line, « CO₂ », « H₂O », published as a `sub` inline (the owner, 18/12/2026, after
 *  a real page; before it « CO2 » was published flat).
 *  Decides: smaller than its host, its baseline lowered, and touching the character before it. NOT here: the run hung
 *  back on its line (`./reseat.ts`), the raised one (`./raised-call.ts`).
 *  Called by: the page flow (`lines/pdf-lines.ts`) and the cells (`tables/render/cell-inlines.ts`). */
import type { CallReading } from "./raised-call";
import { SUBSCRIPT_MAX_DROP_EM, SUBSCRIPT_MAX_SIZE_RATIO, SUBSCRIPT_MIN_DROP_EM, SUBSCRIPT_TOUCH_EM } from "./rules";

/** `host`: an item of the line's own size, on its baseline; `previous`: the item drawn just before, which the index
 *  follows with no white (a small word lower than its neighbour is no index). */
export const isLoweredIndex = (
  item: CallReading,
  host: CallReading | undefined,
  previous: CallReading | undefined,
): boolean => {
  if (host === undefined || previous === undefined || item.text.trim() === "") return false;
  if (/^\s/u.test(item.text) || /\s$/u.test(previous.text)) return false;
  const size = host.fontSize;
  const drop = host.y - item.y;
  return (
    item.fontSize <= SUBSCRIPT_MAX_SIZE_RATIO * size &&
    drop > SUBSCRIPT_MIN_DROP_EM * size &&
    drop <= SUBSCRIPT_MAX_DROP_EM * size &&
    Math.abs(item.x - previous.x - previous.width) <= SUBSCRIPT_TOUCH_EM * size
  );
};
