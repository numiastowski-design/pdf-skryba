/** The PIXELS of a PDF image XObject (ISO 32000-1 §8.9.5), read from the object store that `pdf-source.ts` builds from
 *  our reader, and handed on in a shape that names no reader: the decoding half of the boundary that `pdf-ops.ts` holds
 *  for operators.
 *  NOT here: the original bytes when they can be kept (`extractor/pdf-embedded-images.ts`), nor PNG encoding
 *  (`extractor/png.ts`).
 *
 *  FAILS CLOSED: any unexpected shape returns `undefined`, hence no image rather than a wrong image.
 *
 *  The store's object is typed `unknown`: its shape `{ width, height, kind, data }` is checked here, field by field,
 *  rather than trusted. The pixel kinds (`ImageKindLike`) are INJECTED by the caller, as `OPS` is for `decodeOps`, so
 *  this module stays loadable and testable on its own.
 *
 *  A `get` that throws means the object is not available; it is read as "no image", never as an error to report.
 */

/** The pixel format: defined by the shared PNG writer and re-exported here for this module's callers. The direction
 *  matters: shared code does not depend on a format. */
import type { PixelFormat } from "doc-ir/internal";

export type { PixelFormat };

export interface PdfImageData {
  width: number;
  height: number;
  format: PixelFormat;
  data: ArrayLike<number>;
}

/** What this module needs from a page's object store. Describing less is depending on less. */
export interface ObjectStoreLike {
  get: (objId: string) => unknown;
}

/** The three pixel kinds the store's objects carry. Injected rather than imported. */
export interface ImageKindLike {
  GRAYSCALE_1BPP: number;
  RGB_24BPP: number;
  RGBA_32BPP: number;
}

/** The store's object, or `undefined` when `get` throws (the object is not available) or answers a non-object. */
function readStoredObject(store: ObjectStoreLike, name: string): object | undefined {
  let stored: unknown;
  try {
    stored = store.get(name);
  } catch {
    return undefined;
  }
  return stored === null || typeof stored !== "object" ? undefined : stored;
}

/**
 * The pixels of an image of the store, or `undefined` as soon as something is missing — absent object, unknown format,
 * inconsistent dimensions.
 *
 * **ABSTENTION IS THE INTENDED BEHAVIOUR.** A half-read image would be published AS an image: plausible and wrong. An
 * unknown `kind` is not guessed either: nothing is published rather than channels interpreted wrongly.
 */
export function readImageObject(objs: ObjectStoreLike, name: string, kinds: ImageKindLike): PdfImageData | undefined {
  const stored = readStoredObject(objs, name);
  if (stored === undefined) return undefined;

  const image = stored as { width?: unknown; height?: unknown; kind?: unknown; data?: ArrayLike<number> };
  if (typeof image.width !== "number" || typeof image.height !== "number") return undefined;
  if (image.data === undefined) return undefined;

  const format = toPixelFormat(image.kind, kinds);
  if (format === undefined) return undefined;

  return { width: image.width, height: image.height, format, data: image.data };
}

const toPixelFormat = (kind: unknown, kinds: ImageKindLike): PixelFormat | undefined => {
  if (typeof kind !== "number") return undefined;
  if (kind === kinds.RGB_24BPP) return "rgb-24";
  if (kind === kinds.RGBA_32BPP) return "rgba-32";
  if (kind === kinds.GRAYSCALE_1BPP) return "gray-1";
  return undefined;
};

/** The object number of a store image — `"53R"`, or `"53R2"` for a non-zero generation number — or `undefined`. It names
 *  the image XObject in the document, which lets the embedded-image reader copy a JPEG without decoding it. The shape
 *  is checked, as for the rest of the object. */
export function readImageRef(objs: ObjectStoreLike, name: string): string | undefined {
  const stored = readStoredObject(objs, name);
  if (stored === undefined) return undefined;
  const ref = (stored as { ref?: unknown }).ref;
  return typeof ref === "string" && /^\d+R\d*$/.test(ref) ? ref : undefined;
}
