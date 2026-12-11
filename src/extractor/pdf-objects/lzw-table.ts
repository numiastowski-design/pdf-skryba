/** The LZW code table of a stream (ISO 32000-1 §7.4.4.2): the entry one code stands for, and the table's growth,
 *  frozen at 4 096 codes. Split from `./streams.ts` on 11/12/2026, which decodes the stream around it.
 *  Called by: `./streams.ts` alone. */
import { PdfObjectsRefusal } from "./refusal";

/** `previous` with one byte more, copied without a JavaScript array in between (global review of 11/12/2026). */
function extendedBy(previous: Uint8Array, byte: number): Uint8Array {
  const entry = new Uint8Array(previous.length + 1);
  entry.set(previous);
  entry[previous.length] = byte;
  return entry;
}

/** §7.4.4.2: the entry one code stands for, the table grown by one when the code was already known. The code
 *  just past the table is the one the encoder emitted before we could learn it (`previous` plus its own first
 *  byte), the classic LZW special case; anything beyond that is not this stream. */
export function readLzwEntry(table: Uint8Array[], code: number, previous: Uint8Array | undefined): Uint8Array {
  // §7.4.4.2: the table holds 4 096 codes at most — and once it is full it STOPS GROWING instead of growing for ever.
  // A stream that never emits code 256 would otherwise add one entry per decoded code, tens of millions of objects
  // before the output ceiling: a memory crash where the refusal is promised.
  const isTableFull = table.length >= 4096;
  if (code < table.length) {
    const known = table[code] as Uint8Array;
    if (previous !== undefined && !isTableFull) table.push(extendedBy(previous, known[0] as number));
    return known;
  }
  if (previous === undefined || code !== table.length) throw new PdfObjectsRefusal("stream-decode");
  const entry = extendedBy(previous, previous[0] as number);
  if (!isTableFull) table.push(entry);
  return entry;
}
