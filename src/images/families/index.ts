/** CASE FAMILIES OF A COVER: named layouts of a picture placed over the whole page, each born from a real page (the
 *  trajectory decided on 13/12/2026: every new case becomes a family; later, their specimens train a small embedded
 *  model).
 *  Decides: which edges of the picture a family cuts away, from its measured facts (`coverEdgesOf`); and, before any
 *  pixel is read, whether a placement can fall in a family at all (`isCoverPlacement`).
 *  NOT here: measuring the facts (`../cover-crop.ts`, it owns the pixel and text readings), cutting the pixels
 *  (`../pdf-image-window.ts#cropPixels`).
 *  Called by: `../cover-crop.ts#coverCropOf`. */
import { PLAIN_BAND_UNDER_TITLE } from "./plain-band-under-title";

export type CoverEdge = "top" | "bottom" | "left" | "right";
export const COVER_EDGES: readonly CoverEdge[] = ["top", "bottom", "left", "right"];

/** A box as shares of the picture: `left` and `right` of its width, `top` and `bottom` of its height, row 0 at the top. */
export interface ShareBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** What is measured on a picture's placement, before its pixels: a family is first written in these facts only. */
export interface CoverPlacementFacts {
  /** The placed box's area as a share of the page's. */
  readonly coverage: number;
  /** The page's text runs over the picture, cut to it, as shares of it. A turned run, whose box is not its extent,
   *  counts as the whole picture. */
  readonly texts: readonly ShareBox[];
  /** The picture's drawn width and height, in pt. */
  readonly widthPt: number;
  readonly heightPt: number;
}

/** What is measured on a cover: its placement, and for each edge the share of the picture plain from it
 *  (`../cover-crop.ts#plainShareFrom`). */
export interface CoverFacts extends CoverPlacementFacts {
  readonly plain: Readonly<Record<CoverEdge, number>>;
}

/** A page where the family was seen, and the size its picture is published at. */
export interface CoverFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The published picture's pixel width and height. */
  readonly width: number;
  readonly height: number;
  readonly date: string;
  readonly why: string;
}

export interface CoverFamily {
  readonly name: string;
  /** Whether the placement can fall in the family: the pixels are read only then. */
  readonly considers: (facts: CoverPlacementFacts) => boolean;
  /** The edges the family cuts away; none when it does not hold. */
  readonly edges: (facts: CoverFacts) => readonly CoverEdge[];
  readonly specimens: readonly CoverFamilySpecimen[];
  /** Pages close to the family that it must leave whole: the published picture keeps its size. */
  readonly nearMisses: readonly CoverFamilySpecimen[];
}

export const COVER_FAMILIES: readonly CoverFamily[] = [PLAIN_BAND_UNDER_TITLE];

/** Whether some family considers the placement. */
export const isCoverPlacement = (facts: CoverPlacementFacts): boolean =>
  COVER_FAMILIES.some((family) => family.considers(facts));

/** The edges the first family that holds cuts away; none when no family holds. */
export function coverEdgesOf(facts: CoverFacts): readonly CoverEdge[] {
  for (const family of COVER_FAMILIES) {
    const edges = family.edges(facts);
    if (edges.length > 0) return edges;
  }
  return [];
}
