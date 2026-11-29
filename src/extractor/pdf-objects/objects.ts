/** The shapes of the PDF objects the reader yields (ISO 32000-1 §7.3), as plain data.
 *  Decides: a null dictionary entry is simply absent from `entries`; a name is the latin1 view of its bytes; a stream
 *  holds the position and length of its data, never a copy.
 *  NOT here: decoding of stream data, resolution of references, any typed view of a dictionary.
 *  Also here: `formatReferenceKey`, the one text form of an object reference, shared by every caller that names an object. */

export type PdfDictionary = ReadonlyMap<string, PdfValue>;

export interface PdfReference {
  readonly kind: "ref";
  readonly objectNumber: number;
  readonly generationNumber: number;
}

/** The text name of an object: its object number, `R`, then the generation number only when it is not 0. */
export function formatReferenceKey(ref: { readonly objectNumber: number; readonly generationNumber: number }): string {
  return `${ref.objectNumber}R${ref.generationNumber > 0 ? ref.generationNumber : ""}`;
}

/** `start` is the offset of the first data byte, `length` the byte count (§7.3.8). */
export interface PdfStream {
  readonly kind: "stream";
  readonly dictionary: PdfDictionary;
  readonly start: number;
  readonly length: number;
}

export type PdfValue =
  | { readonly kind: "null" }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "string"; readonly bytes: Uint8Array }
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "array"; readonly items: readonly PdfValue[] }
  | { readonly kind: "dict"; readonly entries: PdfDictionary }
  | PdfReference
  | PdfStream;
