/** CASE FAMILIES OF THE CAPTIONS: named layouts, each born from a real page, decided AFTER the general caption rule
 *  (`../pdf-captions.ts#findCaption`) and over it (the trajectory decided on 13/12/2026: every new case becomes a family;
 *  later, their specimens train a small embedded model).
 *  Decides: whether the measured facts of a caption found by the general rule fall in a family that says « no caption ».
 *  NOT here: measuring those facts (`../pdf-captions.ts#captionFactsOf`, it owns the line and face readings), the
 *  general rule itself.
 *  Called by: `../pdf-captions.ts#findCaptions`. */
import { HEADING_APART_UNDER_IMAGE } from "./heading-apart-under-image";
import { HEADING_FACE_UNDER_IMAGE } from "./heading-face-under-image";

/** What is measured on one caption the general rule found, nothing more: a family is written in these facts only. */
export interface CaptionFacts {
  /** Lines of the caption. */
  readonly lines: number;
  /** Every inked piece of the caption is bold. */
  readonly strong: boolean;
  /** Other lines of the page in the caption's face (font, size, bold, italic) that stand right under no image. */
  readonly sameFaceLinesElsewhere: number;
  /** The gap from the image's bottom down to the caption's top, in sizes of its first line; below 0 it overlaps. */
  readonly gapSizes: number;
  /** The caption's size stands above the page's body size (the size of most characters). */
  readonly aboveBody: boolean;
  /** The paragraph builder reads the caption as headings only. */
  readonly readAsHeading: boolean;
}

/** A page where the family was seen: the line that must not land in an image's cell. */
export interface CaptionFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The text of the line the general rule took as a caption. */
  readonly notCaption: string;
  readonly date: string;
  readonly why: string;
}

export interface CaptionFamily {
  readonly name: string;
  /** The family holds the caption: it is no caption. */
  readonly applies: (facts: CaptionFacts) => boolean;
  readonly specimens: readonly CaptionFamilySpecimen[];
}

export const CAPTION_FAMILIES: readonly CaptionFamily[] = [HEADING_FACE_UNDER_IMAGE, HEADING_APART_UNDER_IMAGE];

/** Whether a family says the caption measured by `facts` is no caption. */
export const isNoCaption = (facts: CaptionFacts): boolean => CAPTION_FAMILIES.some((family) => family.applies(facts));
