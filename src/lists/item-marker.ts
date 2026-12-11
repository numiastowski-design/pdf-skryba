/** WHAT OPENS AN ITEM ON A LINE READ IN BANDS: a lone marker fragment — a number of up to four digits, with an optional
 *  `.` or `)`, or a bullet — and the next inked fragment at least one em (the marker's font size) to its right, a blank,
 *  not a word space. The catalogue's lot numbers stand about three ems from their text; a word space is a quarter to a
 *  third of an em. Moved, unchanged, from `page-plan/pdf-image-anchors.ts` on 11/12/2026 (counter-review: what opens an
 *  item is the lists' to say). Its alphabet differs from the one of a marker inside a text (`./list.ts#readMarker`: one
 *  or two digits and a separator, more bullets, the em dash) on purpose: here the marker is a fragment of its own.
 *  NOT here: what an item becomes in the band (`page-plan/pdf-image-anchors.ts`, which calls this). */

/** A short marker that can open an item: a number of up to four digits, with an optional `.` or `)`, or a bullet. */
const ITEM_MARKER = /^(?:\(?\d{1,4}[.)]?|[•·▪◦‣–-])$/u;

/** The marker that opens an item on this line: its first inked fragment is a marker, and the next inked fragment stands
 *  at least one em to its right. Starting value to calibrate: one em. */
export function findItemMarker<Run extends { text: string; x: number; width: number; fontSize: number }>(
  line: readonly Run[],
): Run | undefined {
  const inked = line.filter((run) => run.text.trim().length > 0);
  const [first, next] = inked;
  if (first === undefined || next === undefined || !ITEM_MARKER.test(first.text.trim())) return undefined;
  return next.x - (first.x + first.width) >= first.fontSize ? first : undefined;
}
