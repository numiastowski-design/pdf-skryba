/** WHICH PICTURE IS OPAQUE THROUGH AND THROUGH: an image XObject whose every sample replaces the backdrop, so that the
 *  text painted under it is not seen (`./glyph-covers.ts`, 11-pmogo p1, 16/12/2026).
 *  Decides: opaque is an image (`/Subtype /Image`) with none of what lets the backdrop through: a soft mask (`/SMask`
 *  other than `/None`, ISO 32000-2 §11.6.5.2), a mask (`/Mask`, a stencil or a colour key, §8.9.6.3 and §8.9.6.4), a
 *  JPEG 2000 alpha used as a soft mask (`/SMaskInData` other than 0, §8.9.5), a stencil (`/ImageMask true`, painted
 *  with the fill colour, §8.9.6.2) or an optional-content group (`/OC`, §8.11.2: the picture may not be shown). Every
 *  doubt says not opaque: a name the resources do not declare, an object that does not read.
 *  NOT here: the graphics state the picture is painted under (its `gs`, its clip: `./glyph-covers.ts`).
 *  Called by: `./pdf-source.ts`, for `./glyph-positions.ts#readGlyphs`. Pure. */
import type { ImageOpacityOf } from "./glyph-positions";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary } from "./pdf-objects/objects";
import { readResourcePart } from "./pdf-objects/refusal";

/** Is this image dictionary free of every mask and layer? */
function isOpaqueImage(doc: PdfObjectsDocument, dictionary: PdfDictionary): boolean {
  const subtype = doc.resolve(dictionary.get("Subtype"));
  if (subtype?.kind !== "name" || subtype.value !== "Image") return false;
  const softMask = doc.resolve(dictionary.get("SMask"));
  if (softMask !== undefined && !(softMask.kind === "name" && softMask.value === "None")) return false;
  const inData = doc.resolve(dictionary.get("SMaskInData"));
  if (inData !== undefined && !(inData.kind === "number" && inData.value === 0)) return false;
  const stencil = doc.resolve(dictionary.get("ImageMask"));
  if (stencil?.kind === "bool" && stencil.value) return false;
  return dictionary.get("Mask") === undefined && dictionary.get("OC") === undefined;
}

/** The opacity reader of a document: `paintImageXObject`'s operands, `[name, resources]`, to whether it is opaque. */
export const imageOpacityOf =
  (doc: PdfObjectsDocument): ImageOpacityOf =>
  (operands) => {
    if (!Array.isArray(operands)) return false;
    const [name, resources] = operands as [unknown, PdfDictionary | undefined];
    if (typeof name !== "string" || resources === undefined) return false;
    return (
      readResourcePart(() => {
        const picture = doc.resolve(doc.resolveDictionary(resources.get("XObject"))?.get(name));
        return picture?.kind === "stream" && isOpaqueImage(doc, picture.dictionary);
      }) === true
    );
  };
