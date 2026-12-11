/** Where every single glyph sits on a PDF page, rebuilt from the operators of the page's content stream (ISO 32000-1
 *  §9.4.4 text space details) — a resolution no run of text gives, and what every geometric decision downstream stands
 *  on. Each glyph's own text is also decomposed here for the six Latin ligature presentation forms (U+FB00-FB06,
 *  `LIGATURE_PRESENTATION_FORMS` below), so that a table cell (`tables/render/cell-text.ts`), which reads glyphs and never any
 *  other text, sees the same letters as the rest of the pipeline.
 *  Decides: that a glyph whose text is a CONTROL character is not published at all, and that a control inside a glyph's
 *  text is removed (`withoutControls`); and that reading the glyphs (`readGlyphs`) is SEPARATE from leaving the hidden
 *  ones out and merging overpaint (`filterGlyphs`), `buildGlyphFragments` being the two in a row: a caller that
 *  decides its hide policy FROM the glyphs filters them instead of walking the operators a second time.
 *  NOT here: decoding the operators themselves (`extractor/pdf-ops-ours.ts`, `extractor/pdf-ops.ts`), nor what the
 *  positions prove (`layout/**`, `extractor/pdf.ts`).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE RECONSTRUCTION (ISO 32000-1 §9.4.2, §9.4.4)
 * ─────────────────────────────────────────────────────────────────────────
 * Three matrices compose, and all three are needed — the text rendering matrix:
 *
 *   Trm = P × Tm × CTM,  with  P = | Tfs×Th   0    0 |
 *                                  |   0     Tfs   0 |
 *                                  |   0     Ts    1 |
 *
 * - **CTM**: the current transformation matrix of the graphics state (`q`/`Q`/`cm`). A font size of 75 under a CTM
 *   scaling by 0.12 is a 9 pt glyph: forgetting the CTM gives a wrong order of magnitude, hence a plausible one.
 * - **Tm / Tlm**: `Td` translates the text LINE matrix (`Tlm`), then `Tm ← Tlm`. A producer may emit a `Td` per glyph
 *   and a `Tm` per line: following `Tm` alone loses almost every position.
 * - **P**: the text space parameters — `Tfs` (font size), `Th` (horizontal scaling), `Ts` (text rise).
 *
 * THE ADVANCE, which gives the width (§9.4.4, horizontal writing):
 *
 *   tx = ((w0 − Tj/1000) × Tfs + Tc + Tw[if space]) × Th
 *
 * `w0` is the glyph's width read by our font reader (`pdf-fonts/widths.ts`, thousandths of an em); `Tj` the position
 * adjustment of a `TJ`, where a NEGATIVE number moves to the right.
 *
 * The width in page space is NOT `w0/1000 × Tfs`: it is taken as the distance between the glyph's origin and that of the
 * next one, both passed through `Trm`. This is what makes it right under rotation, with no special case.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT IS COVERED, AND A FAILURE THAT NAMES WHAT IS NOT
 * ─────────────────────────────────────────────────────────────────────────
 * Covered: `BT`, `ET`, `Tm`, `Td`, `TD`, `T*`, `TL`, `Tf`, `Ts`, `Tr`, `Tc`, `Tw`, `Tz`, `Tj`, `TJ`, and `q`/`Q`/`cm`.
 *
 * - `Tc`, `Tw`, `Tz` are text state parameters (§9.3). `Tw` applies to a glyph our reader marks `isSpace` only: a
 *   single-byte code 32 (§9.3.3).
 * - `TD tx ty` sets the leading to −ty, then moves as `Td` (§9.4.2).
 * - `q`/`Q` save and restore the text state with the CTM (§8.4.1: `Tc`, `Tw`, `Tz`, `TL`, the font size, `Tr`, `Ts`).
 *   The text matrices are not part of it and are not restored.
 * - `'` and `"` never reach this module: our reader (`pdf-ops-ours.ts`) rewrites them into `T*` (plus `Tw` and `Tc`)
 *   and `Tj`. They still throw if they ever arrive.
 *
 * Everything else that looks like a text operator THROWS, naming it, and so does a glyph of a vertical font (its advance
 * runs down the page). Made-up coordinates returned in silence would be worse than a page that says it is unread. The
 * page then keeps no text at all, `PdfSourcePage.glyphsUnavailableReason` says why (`unsupported`), and a `pdf-text-unread`
 * notice names the page.
 *
 * `width` stays the ADVANCE, spacing included. Tried and set aside: the ink width alone (`w0` without `Tc`/`Tw`), which
 * changed no table outcome and moved a paragraph.
 *
 * Type 3 fonts (§9.6.5, a font matrix other than 0.001): the caller may give each font's glyph-space scale
 * (`FontScaleOf`, the `[0]` of the font's `/FontMatrix`, read from our font object, `pdf-font-objects.ts`); the advance
 * is then `w0 × scale × Tfs`. Without it `w0 / 1000` stays.
 */

import { ReaderError } from "doc-ir";
import { computeMaximum, computeMinimum } from "../lib/extent";
import { symbolFontText } from "doc-ir/internal";
import { applyMatrix, composeMatrix, IDENTITY_MATRIX, translateMatrix, type Matrix2D } from "../layout/geometry";
import {
  GRAPHICS_STATE_MAX_DEPTH,
  GraphicsStateStack,
  HiddenLayerStack,
  readFormBBox,
  readFormMatrix,
  type PdfOperator,
  type PdfPathOperand,
} from "./pdf-ops";
import { formWindow, isOutsideWindow, type PageBox } from "./pdf-form-window";
import { narrowClip } from "./pdf-visible-marks";
import { dropDoubleDraws } from "./glyph-double-draw";
import { composeAccents } from "./glyph-accents";

export { GRAPHICS_STATE_MAX_DEPTH };

/** An operation of the stream, already named and UNFOLDED — see `./pdf-ops`, the only file to know the encoding of the
 *  arguments. Alias kept for the callers; the type lives behind the boundary. */
export type NamedOperator = PdfOperator;

/** What the glyph builder REFUSES to guess, as a closed tag set where it throws: the caller classifies the abstention by
 *  its class and tag (`pdf-source.ts#classifyTextUnreadReason`), never by reading its message, which it drops. */
export type GlyphAbstentionTag = "vertical-writing" | "text-operator";

export class GlyphBuilderAbstention extends ReaderError {
  /** `operator`: the name our operator decoder gave, for a test or a development tool; read by nothing in production. */
  constructor(
    readonly tag: GlyphAbstentionTag,
    operator?: string,
  ) {
    super(
      "EXTRACT_FAILED",
      tag === "vertical-writing"
        ? "vertical writing: its advances run down the page and are not computed, refusing to guess"
        : `unsupported text operator ${operator ?? ""}: not covered by the glyph builder, and guessing a position would be worse than failing`,
    );
    this.name = "GlyphBuilderAbstention";
  }
}

export interface GlyphFragment {
  /**
   * One character — except a Latin ligature, ALWAYS decomposed into its letters (see `LIGATURE_PRESENTATION_FORMS`
   * below in this file): a `/ToUnicode` CMap (§9.10.3) may map a code TO the precomposed ligature, so the glyph's own
   * Unicode carries it.
   */
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** `Trm`, the text rendering matrix (§9.4.4) — carries the rotation, which the bounding box cannot carry. */
  matrix: Matrix2D;
  /** Index of the originating paint operation. Two glyphs with the same `runId`
   *  came from the same run: this is what will allow recomposing the text
   *  of a cell, spaces included, once the assignment is done. */
  runId: number;
  /** `isSpace` (single-byte code 32). Marked rather than dropped — the assignment must be able to
   *  ignore it without the text losing it. */
  isSpace: boolean;
  /** How many times this mark was PAINTED at the same place.
   *
   *  Is 1 everywhere, except where the producer goes over its own stroke.
   *  It is not a glyph counter: it is an attribute of THIS glyph —
   *  see the definition at the top of `collapseOverpaint`.
   *
   *  It carries information that the merge would otherwise destroy, and that serves as a
   *  SECOND signal for `colspan`: a generator may paint the label of a merged
   *  cell once per sub-column covered. Two independent readings that must agree. */
  paintCount: number;
  /**
   * Is the glyph STROKED in addition to being filled — text rendering mode 2
   * or 6 (§9.3.6, Table 106)?
   *
   * **THIS IS FAKE BOLD**, the kind a word processor makes when the
   * font family has no weight: it fills the glyph, then
   * outlines its edge, which thickens it. Nothing in the font's name says
   * so, nor does the descriptor — it is a drawing decision, not a
   * property of the font (`tables/detect/pdf-table-detector.ts#textPositionSignals` carries
   * the three forms of bold).
   *
   * Mode 1 (outline ONLY) is deliberately excluded: that is hollow text,
   * a drop cap or a title effect, not bold.
   */
  isStroked: boolean;
  /** The link this glyph's words are tied to (`pdf-links.ts#buildPageLinkTie`), set on a copy by `pdf.ts`; what a table
   *  cell, built from glyphs, reads. Absent on a glyph without a link. */
  href?: string;
  /**
   * Set ONLY by `readGlyphs` (never by a plain `buildGlyphFragments(ops)`): why a viewer does not show this glyph —
   * `"mode"` for text rendering mode 3 (neither fill nor stroke; ISO 32000-1 §9.3.6, Table 106), `"layer"` for
   * optional content whose group is OFF (§8.11), `"paint"` for a glyph filled WHITE on the bare page — a typesetter's
   * marks drawn after `1 g`, for instance. A white glyph over a non-white box painted before it on the page is shown.
   * Written limit: only white is the page's colour here; a text painted in the colour of a coloured box is not caught.
   * `"size"` marks a glyph under `MIN_VISIBLE_HEIGHT`; `"clip"` a glyph wholly outside the window in force (its forms'
   * `/BBox`, ISO 32000-1 §8.10.1, and its clipping paths, §8.5.4) or a mode 7 glyph through which nothing was painted.
   * The rule is "nothing invisible is published".
   */
  hiddenReason?: "mode" | "layer" | "paint" | "size" | "clip";
  /** Set ONLY by `readGlyphs`, on a glyph in a `NOT_PAINTED_MODES` mode that is NOT hidden (mode 7): published, but
   *  not counted as visible text of the page. */
  isUnpainted?: true;
  /** The `Tf` font name in force (the name our reader gives its font object; `PdfTextRun.fontId`). Set by `readGlyphs`. */
  font?: string;
  /** What the text rise (`Ts`) added to `x`, `y`, in page space: `{ x: 0, y: 0 }` without a rise. The baseline of the
   *  glyph is `(x - rise.x, y - rise.y)`: a superscript at the same size stays on its line. */
  rise?: { x: number; y: number };
  /** Counts the boundaries met so far: every marked-content begin or end and every form XObject begin or end adds one.
   *  Two glyphs with the same number lie in the same section of the stream; a text run never crosses a boundary. */
  section?: number;
  /** The innermost marked-content `/MCID` open at this glyph (`BDC`), if any. */
  mcid?: number;
  /** Is any open marked-content level an `/Artifact`? */
  isArtifact?: boolean;
  /** Set ONLY by `readGlyphs`, on the stand-in of a glyph whose font could not be read (`read: "not-ours"`): its
   *  text is empty, `filterGlyphs` never publishes it. It is placed and marked like any other glyph so that ONE filter
   *  says whether that glyph would have been published (`isUnreadFontKept`). */
  isFontUnread?: true;
}

/** The glyph-space scale of a font, `FontMatrix[0]`, for a font whose advance is NOT in thousandths of an em (Type 3);
 *  `undefined` for any other font. Called once per font name per walk. */
export type FontScaleOf = (fontName: string) => number | undefined;

/** Is the font under this name the Symbol font, whose private-use points are translated to the characters they draw
 *  (`symbolFontText` of `doc-ir`)? Called once per font name per walk. */
export type SymbolFontOf = (fontName: string) => boolean;

interface GlyphLike {
  unicode?: string;
  width?: number;
  isSpace?: boolean;
  /** Set on a glyph of a VERTICAL font only (`pdf-ops-ours.ts`). */
  vmetric?: unknown;
  /** Who read the glyph (`pdf-glyph-source.ts#DecodedGlyph.read`): `"not-ours"` for a font we could not read. */
  read?: unknown;
}

/**
 * The six Latin ligature presentation forms — U+FB00 ff, FB01 fi, FB02 fl,
 * FB03 ffi, FB04 ffl, FB05/FB06 st — the ONLY code points this module ever
 * decomposes. `String.prototype.normalize("NFKC")` applies exactly the
 * Unicode Standard's own compatibility decomposition for a code point
 * matching this pattern (`UnicodeData.txt`, the `<compat>` field); nothing
 * else a real PDF glyph paints is touched.
 *
 * WHY DECOMPOSE HERE: a `/ToUnicode` CMap may map a code TO the precomposed
 * ligature, and the runs are normalised later (NFKC) but a table cell reads
 * the glyphs, never the runs (`tables/render/cell-text.ts`). Without this, a ligature
 * word inside a cell would be published with the precomposed character instead
 * of its letters, and would not be found by a search for those letters.
 *
 * Other compatibility characters (a no-break space, the typographic spaces)
 * are kept as they are here: search reads them as word boundaries.
 */
const LIGATURE_PRESENTATION_FORMS = /^[\uFB00-\uFB06]$/;

/** The glyph's text — a ligature decomposed by NFKC (U+FB05 gives "st", which search finds better than a long s;
 *  `LIGATURE_PRESENTATION_FORMS` above has the mechanism).
 *
 *  A glyph of more than one code unit is also composed (NFC): a producer may give « é » the Unicode « e » + U+0301,
 *  which a search typed with the precomposed « é » does not match. It is done HERE, on the glyph, so that a run built
 *  from glyphs, a link walking the glyphs of a word (`pdf-links.ts`) and a table cell all count the same characters. A
 *  mark painted as a glyph of its own after its base is not composed here (`glyph-accents.ts` does it). */
function glyphText(unicode: string): string {
  if (LIGATURE_PRESENTATION_FORMS.test(unicode)) return unicode.normalize("NFKC");
  if (unicode.length > 1) return unicode.normalize("NFC");
  return unicode;
}

/** Operators that MOVE the text and that this module does not cover. Throwing
 *  rather than ignoring: ignoring them would give wrong positions in silence.
 *
 *  `'` and `"` are here although our reader never emits them (see the header): if
 *  that changes, the page keeps no text (and says so) instead of being misplaced.
 *  `T*` and `TD` are not: both are fully determined by `Td` and `TL` (§9.4.2). */
const UNSUPPORTED_MOVING_OPERATORS = new Set(["nextLineShowText", "nextLineSetSpacingShowText"]);

/** The part of the graphics state this module reads — what `q` saves and `Q`
 *  restores (§8.4.1). The text and text line matrices are NOT in it. */
interface TextState {
  ctm: Matrix2D;
  /** The window of the enclosing forms (`./pdf-form-window.ts`): a glyph wholly outside it is clipped away. */
  window: PageBox | undefined;
  /** `Tf`'s size (Tfs), before the CTM. */
  fontSize: number;
  /** `Tf`'s font name. */
  fontName: string;
  /** `Ts`, the text rise. */
  rise: number;
  /** `Tr`, the text rendering mode. 0 by default: fill only. */
  textRenderMode: number;
  /** The non-stroking colour in force, `#rrggbb` lower-case; black on a fresh page (§8.6.8), `undefined` after a colour
   *  set in a space we do not convert (`setFillColourUnknown`). Saved and restored with the graphics state. */
  fillColour: string | undefined;
  /** `TL`. Moves nothing by itself: read by `T*` and set by `TD`. */
  leading: number;
  /** `Tz` / 100 (Th). */
  horizontalScaling: number;
  /** `Tc`, in unscaled text space units. */
  characterSpacing: number;
  /** `Tw`, added to a glyph marked `isSpace` only. */
  wordSpacing: number;
}

/** Text operators with no effect on the GEOMETRY — ignored knowingly.
 *  `setTextRenderingMode` decides visibility, not position (the invisible OCR layer is detected by
 *  `tables/detect/pdf-table-detector.ts#walkPage`). */
const IGNORED_TEXT_OPERATORS = new Set(["setTextRenderingMode", "beginText", "endText"]);

/**
 * The floor under which nobody reads a glyph, in points. One measure, the rendered height of the glyph
 * (`hypot(textRenderingMatrix.c, textRenderingMatrix.d)`, the definition of `PdfTextRun.fontSize`), refuses two gaps of « What Users See Is Not What
 * Models Read » (arXiv:2606.15020): EG07, a near-zero font size (`0.01 Tf`), and EG12, a degenerate text matrix
 * (`d = 0`).
 *
 * What bounds the floor from above is our own geometry, not human legibility. Tried and set aside: 1 pt. A diagonal
 * watermark whose rotation is lost upstream reaches us upright and 0.8 pt high, so 1 pt dropped a visible word.
 *
 * Starting value to calibrate, with its two populations: real text as we see it, 0.792 pt at the lowest (that
 * watermark; legible text starts at 3.5 pt); hostile, 0.01 pt and 0.
 * Written limit: a text between this floor and legibility (about 3 pt) is still published. Tightening the floor
 * first takes reading a watermark's real geometry.
 */
export const MIN_VISIBLE_HEIGHT = 0.25;

/** Text rendering modes that paint NOTHING themselves: 3 (neither fill nor stroke) and 7 (add to the clip only) - ISO
 *  32000-1 §9.3.6, Table 106. ONE set for "does this page have visible text": the scan/OCR-layer verdict of
 *  `tables/detect/pdf-table-detector.ts` and the filter of `pdf-hidden-text.ts` both count only glyphs outside it, so they cannot
 *  disagree on a page (a scan with an OCR layer and some mode 7 text is an OCR page for both). */
export const NOT_PAINTED_MODES: ReadonlySet<number> = new Set([3, 7]);

/** Mode 7: the text only adds its outline to the clip (ISO 32000-1 §9.3.6, Table 106). The operator paints nothing
 *  itself; what follows in the same `q` may be painted through the letters. */
const CLIP_ONLY_MODE = 7;

/** The modes whose text is HIDDEN by the rule "Nothing invisible" (what is dropped): only 3. Mode 7 is published
 *  (a gradient title exported from a slide program is visible through its clip). Bias, chosen: an
 *  unpainted stencil is published. */
export const INVISIBLE_TEXT_MODES: ReadonlySet<number> = new Set([3]);

/** Is a glyph a viewer does not show left out? A hidden layer always; a mode 3 glyph only when `shouldDropModeHidden`. */
export const isGlyphDropped = (hidden: GlyphFragment["hiddenReason"], shouldDropModeHidden: boolean): boolean =>
  hidden === "layer" || hidden === "paint" || (hidden === "mode" && shouldDropModeHidden);

/** How `buildGlyphFragments` treats glyphs a viewer does not show ("nothing invisible is published"). */
export interface HidePolicy {
  /** Whether an optional-content group (`pdf-layers.ts`, ISO 32000-1 §8.11) is shown. */
  isLayerVisible: (group: unknown) => boolean;
  /** Drop mode 3 glyphs. False on a page whose every glyph is invisible: that is an OCR layer over a scan, which
   *  stays published (the `hasOcrLayer` verdict of `tables/detect/pdf-table-detector.ts`). */
  shouldDropModeHidden: boolean;
}

/** Text rendering modes that FILL THEN STROKE — fake bold. Mode 1
 *  strokes without filling: that is hollow text, not bold. */
const STROKED_TEXT_MODES = new Set([2, 6]);

/** Anything that is neither handled, nor ignored, nor a text operator at all.
 *  We only throw on what LOOKS like text: the stream also holds
 *  colours, paths and images, which do not concern us. */
const looksLikeTextOperator = (op: string): boolean => /text|font|leading|charspac|wordspac|hscale/i.test(op);

/** `transform` and `setTextMatrix` ALREADY arrive as a `Matrix2D` (`pdf-ops-ours.ts`, `pdf-ops.ts#decodeOperators`). This
 *  module only knows ordinary matrices; if it receives anything else, it throws rather than build on an invented
 *  geometry. */
const readMatrixOperand = (args: unknown, op: string): Matrix2D => {
  const m = args as Partial<Matrix2D> | undefined;
  if (
    m === undefined ||
    typeof m.a !== "number" ||
    typeof m.b !== "number" ||
    typeof m.c !== "number" ||
    typeof m.d !== "number" ||
    typeof m.e !== "number" ||
    typeof m.f !== "number"
  ) {
    // An INTERNAL contract broken, never the file's fault: `UNKNOWN`, which a page's reason reads as `unexpected`.
    throw new ReaderError("UNKNOWN", `${op}: expected a decoded matrix (see pdf-ops.decodeOps), got something else`);
  }
  return { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f };
};

/** The operand at `index` when it is a number, else 0. */
const readNumberOperand = (args: unknown, index: number): number => {
  const operand: unknown = Array.isArray(args) ? args[index] : undefined;
  return typeof operand === "number" ? operand : 0;
};

/**
 * The operator stream of ONE page → one fragment per glyph, in page space.
 *
 * Throws `EXTRACT_FAILED`, naming the operator, as soon as it meets an
 * uncovered text move: better a document that visibly fails than a
 * table published on invented coordinates.
 */
export function buildGlyphFragments(
  ops: readonly NamedOperator[],
  hide?: HidePolicy,
  fontScaleOf?: FontScaleOf,
  symbolFontOf?: SymbolFontOf,
): GlyphFragment[] {
  return filterGlyphs(readGlyphs(ops, hide?.isLayerVisible, fontScaleOf, symbolFontOf), hide);
}

/** The second half of `buildGlyphFragments`: the glyphs `readGlyphs` gave, the hidden ones left out, overpaint merged. A caller that has already
 *  read the glyphs (to decide the hide policy from them) passes them here instead of walking the operators a second time. */
export function filterGlyphs(all: GlyphFragment[], hide?: HidePolicy): GlyphFragment[] {
  const readable = hasVisibleText(all);
  const kept: GlyphFragment[] = [];
  // `isUnpainted` is a marker for the filter only: it is taken out of the published glyph. `hiddenReason` too — and it is
  // stripped on BOTH paths, since a size mark is set whether or not the page has a hiding policy.
  // eslint-disable-next-line sonarjs/no-unused-vars -- rest-destructure to omit a key from the published glyph
  for (const { hiddenReason, isUnpainted: _unpainted, ...glyph } of all) {
    // The stand-in of an unreadable font's glyph is never published: it only feeds `isUnreadFontKept`.
    if (glyph.isFontUnread === true || isFilteredOut(hiddenReason, readable, hide)) continue;
    kept.push(glyph);
  }
  return composeAccents(dropDoubleDraws(collapseOverpaint(kept)));
}

/** Would a glyph of a font we could not read have been PUBLISHED, its font readable? The one filter of the published
 *  text (`isFilteredOut`, the same page-level `readable`) decides, on the stand-ins `readGlyphs` places (nothing
 *  invisible in the source is published nor expected, so an invisible glyph of such a font is no missing word). */
export function isUnreadFontKept(all: readonly GlyphFragment[], hide?: HidePolicy): boolean {
  const readable = hasVisibleText(all);
  return all.some((glyph) => glyph.isFontUnread === true && !isFilteredOut(glyph.hiddenReason, readable, hide));
}

/** Decided at page level, like the mode 3 rule and for the same reason: a page whose whole text is under the floor
 *  is no injection, it is a page drawn at a scale (an imposition, a `cm` of 0.05). A tiny glyph is dropped only when
 *  the page carries one that is not. A
 *  stand-in of an unreadable font has no text, so it never makes a page readable. */
const hasVisibleText = (all: readonly GlyphFragment[]): boolean =>
  all.some(
    (glyph) =>
      glyph.hiddenReason === undefined && glyph.isUnpainted === undefined && !glyph.isSpace && glyph.text.trim() !== "",
  );

/** Is a glyph with this mark left out of the published text? `size` and `clip` hold without a hiding policy:
 *  neither a size nor an empty clip shows in an operator, so no pre-scan can announce them. */
const isFilteredOut = (
  hidden: GlyphFragment["hiddenReason"],
  readable: boolean,
  hide: HidePolicy | undefined,
): boolean =>
  hidden === "size" || hidden === "clip"
    ? readable
    : hide !== undefined && isGlyphDropped(hidden, hide.shouldDropModeHidden);

/** The open marked-content levels of a page: their `/MCID`s and which are an `/Artifact`. Both answers a glyph needs are kept
 *  up to date on push and pop, so that reading them is O(1) however deep the stack (a hostile page opens a million `BDC`
 *  without `EMC`; scanning the stack at each glyph would be quadratic). */
export class MarkedContentStack {
  /** For each level, the innermost mcid defined at that level or below (a `BMC` without mcid inherits). */
  private readonly mcids: (number | undefined)[] = [];
  private readonly artifacts: boolean[] = [];
  private artifactDepth = 0;

  push(mcid: number | undefined, artifact: boolean): void {
    this.mcids.push(mcid ?? this.innermostMcid);
    this.artifacts.push(artifact);
    if (artifact) this.artifactDepth += 1;
  }

  pop(): void {
    if (this.mcids.length === 0) return;
    this.mcids.pop();
    if (this.artifacts.pop() === true) this.artifactDepth -= 1;
  }

  get innermostMcid(): number | undefined {
    return this.mcids[this.mcids.length - 1];
  }

  get isInArtifact(): boolean {
    return this.artifactDepth > 0;
  }
}

/** What the walk over one page's operators carries from one operator to the next. */
interface GlyphWalk {
  /** `BDC /OC` sections have their own stack, independent of `q`/`Q`. */
  readonly layers: HiddenLayerStack;
  readonly stack: GraphicsStateStack<TextState>;
  textMatrix: Matrix2D;
  lineMatrix: Matrix2D;
  readonly glyphs: GlyphFragment[];
  /** Boundary counter (`GlyphFragment.section`). */
  section: number;
  /** The open marked-content levels. */
  readonly markedContent: MarkedContentStack;
  /** The boxes of every NON-white fill and every image painted so far, in page space: what shelters a white glyph drawn over them. */
  readonly shelterBoxes: {
    readonly xMin: number;
    readonly xMax: number;
    readonly yMin: number;
    readonly yMax: number;
  }[];
  /** Set once `shelterBoxes` holds `MAX_SHELTER_BOXES_PER_PAGE`: from then on no white glyph is dropped. */
  isShelterListFull: boolean;
  readonly fontScaleOf: FontScaleOf | undefined;
  /** `fontScaleOf` answers, by font name. */
  readonly fontScales: Map<string, number | undefined>;
  readonly symbolFontOf: SymbolFontOf | undefined;
  /** `symbolFontOf` answers, by font name. */
  readonly symbolFonts: Map<string, boolean>;
  /** Mode 7: a clip text is visible only through what is painted through it. Three values say it: the
   *  current `q`/`Q` depth, the number of paints since the page began, and the clip glyphs not yet judged. */
  depth: number;
  paintsSoFar: number;
  clipGlyphs: { index: number; depth: number; paintsAt: number }[];
}

/** Judges the clip glyphs whose `q` has just closed: if nothing was painted since they were drawn, their outline
 *  never showed anything. `toDepth` is the depth after the `Q` (-1 at the end of the page, to empty the list). */
function settleClipGlyphs(walk: GlyphWalk, toDepth: number): void {
  const pending: GlyphWalk["clipGlyphs"] = [];
  for (const clip of walk.clipGlyphs) {
    if (clip.depth <= toDepth) {
      pending.push(clip);
      continue;
    }
    if (walk.paintsSoFar === clip.paintsAt) {
      const glyph = walk.glyphs[clip.index];
      if (glyph !== undefined) glyph.hiddenReason = "clip";
    }
  }
  walk.clipGlyphs = pending;
}

/** Td, TD and T*: the translation applies to the LINE matrix, then Tm takes Tlm. */
const moveLine = (walk: GlyphWalk, tx: number, ty: number): void => {
  walk.lineMatrix = composeMatrix(translateMatrix(tx, ty), walk.lineMatrix);
  walk.textMatrix = walk.lineMatrix;
};

/** `q`, `Q`, `cm`, `Tr`: the graphics-state operators. Returns false for any other operator. */
function applyGraphicsStateOperator(op: string, args: unknown, walk: GlyphWalk): boolean {
  const { stack } = walk;
  switch (op) {
    case "save":
      stack.save();
      walk.depth += 1;
      return true;
    case "restore":
      stack.restore();
      walk.depth = Math.max(0, walk.depth - 1);
      settleClipGlyphs(walk, walk.depth);
      return true;
    case "transform": {
      const state = stack.current;
      state.ctm = composeMatrix(readMatrixOperand(args, "transform"), state.ctm);
      return true;
    }
    case "setTextRenderingMode":
      stack.current.textRenderMode = typeof args === "number" ? args : readNumberOperand(args, 0);
      return true;
    default:
      return false;
  }
}

const WHITE = "#ffffff";
/** Modes that STROKE the outline (1, 2, 5, 6; ISO 32000-1 Table 106). The stroke colour is not tracked, so a white fill
 *  says nothing about what is painted: such a glyph is never called white on the bare page. */
const STROKING_MODES: ReadonlySet<number> = new Set([1, 2, 5, 6]);

/** HOW MANY SHELTER BOXES A PAGE KEEPS. Each white glyph is tested against every box, so a page of
 *  B boxes and G white glyphs costs B x G. Past the cap no box is kept and no white glyph of the page is dropped: the
 *  bias is « we publish ». Starting value to calibrate. */
export const MAX_SHELTER_BOXES_PER_PAGE = 20_000;
const FILL_PAINTS = new Set(["fill", "eoFill", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke"]);
/** The paints that show ink without filling: mode 7 is judged on them too (a title clipped, then stroked). */
const STROKE_PAINTS = new Set(["stroke", "closeStroke"]);
const UNIT_SQUARE = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
const IMAGE_PAINTS = new Set(["paintImageXObject", "paintInlineImageXObject"]);

/** The fill colour in force (`rg`, `g`, `k`, or a space we do not convert). Returns false for any other operator. */
function applyFillColourOperator(op: string, args: unknown, walk: GlyphWalk): boolean {
  if (op === "setFillRGBColor") {
    const hex: unknown = Array.isArray(args) ? args[0] : args;
    if (typeof hex === "string") walk.stack.current.fillColour = hex.toLowerCase();
    return true;
  }
  if (op === "setFillColourUnknown") {
    walk.stack.current.fillColour = undefined;
    return true;
  }
  return false;
}

/** What shelters a white glyph: the paths filled in a non-white colour, the images painted, a stencil painted dark.
 *  Returns false for any other operator. */
function applyShelterOperator(op: string, args: unknown, walk: GlyphWalk): boolean {
  const { fillColour } = walk.stack.current;
  // An UNKNOWN colour (`setFillColourUnknown`: a space we do not convert, a pattern) counts as not white: the bias is
  // « we publish », so what it paints shelters the white text above it.
  const isDark = fillColour !== WHITE;
  if (op === "paintShading") {
    // `sh` paints the whole clip, which we do not track: its box is unknown, so it shelters the whole page from here on.
    walk.shelterBoxes.push({ xMin: -Infinity, xMax: Infinity, yMin: -Infinity, yMax: Infinity });
    walk.paintsSoFar += 1;
    return true;
  }
  if (op === "constructPath") {
    if (isDark) rememberFilledPath(args, walk);
    const paint = (args as { paint?: string } | null)?.paint;
    if (paint !== undefined && (FILL_PAINTS.has(paint) || STROKE_PAINTS.has(paint))) walk.paintsSoFar += 1;
    return true;
  }
  if (IMAGE_PAINTS.has(op) || (op === "paintImageMaskXObject" && isDark)) {
    walk.paintsSoFar += 1;
    // An image is drawn in the unit square under the CTM (§8.9.4); a stencil is painted with the fill colour.
    rememberShelterBox(UNIT_SQUARE, walk);
    return true;
  }
  return false;
}

/** A path FILLED (the caller checked the colour is not white): its box, in page space, joins what shelters white text
 *  drawn after it. The box is the path's `minMax` (curves included — a disc is all curves, and the decoded subpaths stop
 *  at the first), else its decoded points. */
function rememberFilledPath(args: unknown, walk: GlyphWalk): void {
  const path = args as { paint?: string; subpaths?: { x: number; y: number }[][]; minMax?: number[] } | null;
  if (path === null || typeof path !== "object" || path.paint === undefined || !FILL_PAINTS.has(path.paint)) return;
  const box = path.minMax;
  if (box !== undefined && box.length === 4) {
    rememberShelterBox(
      [
        { x: box[0]!, y: box[1]! },
        { x: box[2]!, y: box[1]! },
        { x: box[2]!, y: box[3]! },
        { x: box[0]!, y: box[3]! },
      ],
      walk,
    );
    return;
  }
  if (Array.isArray(path.subpaths)) rememberShelterBox(path.subpaths.flat(), walk);
}

/** The box of these points, under the CTM, joins what shelters white text drawn after it. */
function rememberShelterBox(points: readonly { x: number; y: number }[], walk: GlyphWalk): void {
  if (points.length === 0) return;
  if (walk.shelterBoxes.length >= MAX_SHELTER_BOXES_PER_PAGE) {
    walk.isShelterListFull = true;
    return;
  }
  const { ctm } = walk.stack.current;
  const placed = points.map((point) => applyMatrix(ctm, point.x, point.y));
  walk.shelterBoxes.push({
    xMin: computeMinimum(placed, (point) => point.x),
    xMax: computeMaximum(placed, (point) => point.x),
    yMin: computeMinimum(placed, (point) => point.y),
    yMax: computeMaximum(placed, (point) => point.y),
  });
}

/** The box a glyph covers on the page: from its origin to the next, and up by its height along the text's vertical
 *  (the rendering matrix's second column), so a turned glyph gives the box of its four corners. */
function glyphBox(origin: { x: number; y: number }, next: { x: number; y: number }, rendering: Matrix2D): PageBox {
  const xs = [origin.x, next.x, origin.x + rendering.c, next.x + rendering.c];
  const ys = [origin.y, next.y, origin.y + rendering.d, next.y + rendering.d];
  return { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
}

/** Is a glyph painted WHITE on the bare page — its MIDDLE over no non-white box painted before it? Then a viewer does not
 *  show it. Its origin was asked first: a cell's text set from the very edge of its fill (Word, moj guidance p23) fell
 *  a rounding error outside it, and its first letter was dropped. */
const isWhiteOnBarePageAt = (walk: GlyphWalk, glyph: PageBox): boolean =>
  walk.stack.current.fillColour === WHITE &&
  !walk.isShelterListFull &&
  !STROKING_MODES.has(walk.stack.current.textRenderMode) &&
  !walk.shelterBoxes.some((box) => isPointInBox((glyph.xMin + glyph.xMax) / 2, (glyph.yMin + glyph.yMax) / 2, box));
const isPointInBox = (x: number, y: number, box: PageBox): boolean =>
  x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax;

/** The begin and end of a form XObject. Returns false for any other operator. */
function applyFormOperator(op: string, args: unknown, walk: GlyphWalk): boolean {
  const { stack } = walk;
  if (op === "paintFormXObjectBegin") {
    // A form XObject runs in its own graphics state; its /Matrix is concatenated
    // to the CTM before its content (ISO 32000-1 8.10.1). Past the depth cap the
    // form is not isolated; its End is paired like a surplus `Q`.
    // Its /BBox clips what it draws (same section), read through the new CTM.
    const { ctm } = stack.current;
    const formMatrix = readFormMatrix(args);
    stack.form((top) => {
      const next = formMatrix === undefined ? ctm : composeMatrix(formMatrix, ctm);
      return { ...top, ctm: next, window: formWindow(readFormBBox(args), next, top.window) };
    });
    walk.section += 1;
  } else if (op === "paintFormXObjectEnd") {
    stack.restore();
    walk.section += 1;
  } else {
    return false;
  }
  return true;
}

/** A clipping path (`W`/`W*`, §8.5.4) narrows the window like a form's /BBox: a glyph wholly outside it is not shown
 *  (decided 05/12/2026: everything the reader does not see is cleaned). Its box stands for its shape: a little more is
 *  shown than should be, never less. The path's painting, if any, is the shelter walk's (`applyShelterOperator`). */
function narrowWindowToClipPath(args: unknown, walk: GlyphWalk): void {
  const path = args as PdfPathOperand | null;
  if (path === null || typeof path !== "object" || path.clip !== true || !Array.isArray(path.subpaths)) return;
  const top = walk.stack.current;
  top.window = narrowClip(path, { matrix: top.ctm, clip: top.window });
}

/** `BMC`/`BDC`/`EMC`: the marked-content operators. Returns false for any other operator. */
function applyMarkedContentOperator(
  op: string,
  args: unknown,
  walk: GlyphWalk,
  isLayerVisible: ((group: unknown) => boolean) | undefined,
): boolean {
  switch (op) {
    case "beginMarkedContent":
    case "beginMarkedContentProps":
      walk.layers.enter(op, args, isLayerVisible);
      enterMarkedContent(args, walk);
      return true;
    case "endMarkedContent":
      walk.layers.leave();
      walk.markedContent.pop();
      walk.section += 1;
      return true;
    default:
      return false;
  }
}

/** Opens one marked-content level: its `/MCID`, and whether its tag is `/Artifact`. */
function enterMarkedContent(args: unknown, walk: GlyphWalk): void {
  // `BDC`: [tag, MCID or null], the tag already a string; `BMC`: [tag] with the tag still a name object `{ name }`
  // (a producer may tag its footer with `BMC`).
  const list = Array.isArray(args) ? (args as unknown[]) : [];
  const tag = typeof list[0] === "string" ? list[0] : (list[0] as { name?: unknown } | null | undefined)?.name;
  walk.markedContent.push(
    typeof list[1] === "number" && Number.isInteger(list[1]) ? list[1] : undefined,
    tag === "Artifact",
  );
  walk.section += 1;
}

/** The operators of the graphics state, of form XObjects and of marked content. Returns false for any other operator. */
function applyNonTextOperator(
  op: string,
  args: unknown,
  walk: GlyphWalk,
  isLayerVisible: ((group: unknown) => boolean) | undefined,
): boolean {
  if (op === "constructPath") narrowWindowToClipPath(args, walk);
  return (
    applyGraphicsStateOperator(op, args, walk) ||
    applyFillColourOperator(op, args, walk) ||
    applyShelterOperator(op, args, walk) ||
    applyFormOperator(op, args, walk) ||
    applyMarkedContentOperator(op, args, walk, isLayerVisible)
  );
}

/** The operators that place the text and line matrices: `BT`, `Tm`, `Td`, `TD`, `T*`. Returns false for any other operator. */
function applyTextPositioningOperator(op: string, args: unknown, walk: GlyphWalk): boolean {
  switch (op) {
    case "beginText":
      walk.textMatrix = IDENTITY_MATRIX;
      walk.lineMatrix = IDENTITY_MATRIX;
      return true;
    case "setTextMatrix":
      walk.textMatrix = readMatrixOperand(args, "setTextMatrix");
      walk.lineMatrix = walk.textMatrix;
      return true;
    case "moveText":
      moveLine(walk, readNumberOperand(args, 0), readNumberOperand(args, 1));
      return true;
    case "setLeadingMoveText":
      // `TD tx ty` ≡ `−ty TL` then `tx ty Td` (§9.4.2).
      walk.stack.current.leading = -readNumberOperand(args, 1);
      moveLine(walk, readNumberOperand(args, 0), readNumberOperand(args, 1));
      return true;
    case "nextLine":
      // `T*` ≡ `Td 0 −TL`, to the letter (§9.4.2).
      moveLine(walk, 0, -walk.stack.current.leading);
      return true;
    default:
      return false;
  }
}

/** The operators that set a field of the text state: `TL`, `Tf`, `Ts`, `Tc`, `Tw`, `Tz`. Returns false for any other operator. */
function applyTextStateOperator(op: string, args: unknown, state: TextState): boolean {
  switch (op) {
    case "setLeading":
      // `TL` alone moves nothing: it feeds `T*`. Following it is what makes `T*` exact instead of guessed.
      state.leading = readNumberOperand(args, 0);
      return true;
    case "setFont":
      state.fontSize = Math.abs(readNumberOperand(args, 1));
      state.fontName = Array.isArray(args) && typeof args[0] === "string" ? args[0] : "";
      return true;
    case "setTextRise":
      state.rise = readNumberOperand(args, 0);
      return true;
    case "setCharSpacing":
      state.characterSpacing = readNumberOperand(args, 0);
      return true;
    case "setWordSpacing":
      state.wordSpacing = readNumberOperand(args, 0);
      return true;
    case "setHScale":
      state.horizontalScaling = readNumberOperand(args, 0) / 100;
      return true;
    default:
      return false;
  }
}

/** Any operator but a text-showing one: graphics state, colour, paints, forms, marked content, text positioning and
 *  text state. Returns false for an operator none of them covers. */
function applyOperator(
  op: string,
  args: unknown,
  walk: GlyphWalk,
  isLayerVisible: ((group: unknown) => boolean) | undefined,
): boolean {
  return (
    applyNonTextOperator(op, args, walk, isLayerVisible) ||
    applyTextPositioningOperator(op, args, walk) ||
    applyTextStateOperator(op, args, walk.stack.current)
  );
}

/** Is this an operator that moves or sets text and that no branch above covers? Guessing a position would be worse than failing. */
const isUnsupportedTextOperator = (op: string): boolean =>
  UNSUPPORTED_MOVING_OPERATORS.has(op) || (looksLikeTextOperator(op) && !IGNORED_TEXT_OPERATORS.has(op));

/** The marks a glyph carries when the caller asked to know what a viewer does not show (`GlyphFragment.hiddenReason`). */
const NO_MARK = {};
const LAYER_MARK = { hiddenReason: "layer" as const };
const MODE_MARK = { hiddenReason: "mode" as const };
const PAINT_MARK = { hiddenReason: "paint" as const };
const SIZE_MARK = { hiddenReason: "size" as const };
const CLIP_MARK = { hiddenReason: "clip" as const };
const UNPAINTED_MARK = { isUnpainted: true as const };
const UNREAD_FONT_MARK = { isFontUnread: true as const };
type HiddenMark = Pick<GlyphFragment, "hiddenReason" | "isUnpainted">;
/** A glyph's mark, in the order of the verdicts: its size first and its form window (both hold without a hiding
 *  policy: neither shows in an operator a pre-scan could announce), then its layer,
 *  its mode, and white on white. `isWhiteOnBarePageAt` costs a search, so it is evaluated in its branch only. */
function readGlyphMark(
  walk: GlyphWalk,
  isLayerVisible: ((group: unknown) => boolean) | undefined,
  textRenderMode: number,
  height: number,
  origin: { x: number; y: number },
  next: { x: number; y: number },
  rendering: Matrix2D,
): HiddenMark {
  if (height < MIN_VISIBLE_HEIGHT) return SIZE_MARK;
  // The glyph's box is measured inside a window only (a form, a clipping path): without one there is none to leave.
  const { window } = walk.stack.current;
  if (window !== undefined && isOutsideWindow(glyphBox(origin, next, rendering), window)) return CLIP_MARK;
  if (isLayerVisible === undefined) return NO_MARK;
  const white = isWhiteOnBarePageAt(walk, glyphBox(origin, next, rendering));
  return readHiddenMark(walk.layers.isHidden, textRenderMode, white);
}

function readHiddenMark(layerHidden: boolean, textRenderMode: number, whiteOnPage: boolean): HiddenMark {
  if (layerHidden) return LAYER_MARK;
  if (INVISIBLE_TEXT_MODES.has(textRenderMode)) return MODE_MARK;
  if (NOT_PAINTED_MODES.has(textRenderMode)) return UNPAINTED_MARK;
  return whiteOnPage ? PAINT_MARK : NO_MARK;
}

const NO_RISE: Readonly<{ x: number; y: number }> = Object.freeze({ x: 0, y: 0 });

/** The scale of a font's glyph space, asked of the caller once per font name per walk. */
function readFontScale(walk: GlyphWalk, fontName: string): number | undefined {
  if (walk.fontScaleOf === undefined) return undefined;
  if (!walk.fontScales.has(fontName)) walk.fontScales.set(fontName, walk.fontScaleOf(fontName));
  return walk.fontScales.get(fontName);
}

/** Is the font the Symbol font, asked of the caller once per font name per walk. */
function isSymbolFontInWalk(walk: GlyphWalk, fontName: string): boolean {
  if (walk.symbolFontOf === undefined) return false;
  let answer = walk.symbolFonts.get(fontName);
  if (answer === undefined) {
    answer = walk.symbolFontOf(fontName);
    walk.symbolFonts.set(fontName, answer);
  }
  return answer;
}

/** The glyph's Unicode text, its private-use points translated when the font is Symbol. */
const readGlyphUnicode = (unicode: string | undefined, inSymbolFont: boolean): string =>
  inSymbolFont ? symbolFontText(unicode ?? "") : (unicode ?? "");

/** 🔴 WE ABSTAIN RATHER THAN PUBLISH AN INVENTED CHARACTER. When nothing says what a code paints — a glyph named `g03`,
 *  a CID without `/ToUnicode` — reading the CODE as if it were a character gives U+0003 for `g03`: a CONTROL character.
 *  A control character is never the content of a document: it is invisible, and nothing invisible is published. The
 *  tab is kept, because a document can really carry it. The set: C0 but the tab, DEL, C1. */
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/gu;

/** 🔴 THE CONTROLS ARE REMOVED FROM EVERY GLYPH'S TEXT, not only from a glyph made of them: a `/ToUnicode` (§9.10.3)
 *  may map a code to « A » + U+0007, and that U+0007 would be an invented character.
 *  The rule lives HERE because every reading of a glyph's text starts here. The published runs and the second
 *  reading the conservation check compares them with (`pdf-reference-ours.ts`) both take `GlyphFragment.text`, so
 *  the two readings agree. A rule in the font layer would miss the glyph names and the Symbol translation. */
const withoutControls = (text: string): string => text.replace(CONTROL_CHARACTERS, "");

/** What a shown glyph places: its text without controls, or — for a glyph of a font we could not read
 *  (`read: "not-ours"`) — a stand-in with no text, placed and marked like the others so the filter of the
 *  published text can judge it (`isUnreadFontKept`); `undefined` for a glyph that places nothing (no text, or only
 *  invented control characters). */
function readPlacedText(shown: GlyphLike, inSymbolFont: boolean): { text: string; isFontUnread?: true } | undefined {
  const unicode = readGlyphUnicode(shown.unicode, inSymbolFont);
  if (unicode.length === 0) return shown.read === "not-ours" ? { text: "", ...UNREAD_FONT_MARK } : undefined;
  const kept = withoutControls(unicode);
  return kept.length === 0 ? undefined : { text: glyphText(kept) };
}

/** How far the text rise moved the origin: the gap to where the same glyph would sit with a rise of zero. */
function measureRiseShift(
  rise: number,
  textSpaceParameters: Matrix2D,
  textToDevice: Matrix2D,
  origin: { x: number; y: number },
): { x: number; y: number } {
  if (rise === 0) return NO_RISE;
  const flat = applyMatrix(composeMatrix({ ...textSpaceParameters, f: 0 }, textToDevice), 0, 0);
  return { x: origin.x - flat.x, y: origin.y - flat.y };
}

/** The horizontal displacement after a glyph, in unscaled text space (§9.4.4): `(w0 × Tfs + Tc + Tw) × Th`, `Tw` for
 *  a glyph marked `isSpace` only. `w0` is in thousandths of an em, or in glyph space scaled by `fontScale` (Type 3). */
function computeAdvance(shown: GlyphLike, fontScale: number | undefined, state: TextState): number {
  const { fontSize, characterSpacing, wordSpacing, horizontalScaling } = state;
  const glyphAdvance = fontScale === undefined ? (shown.width ?? 0) / 1000 : (shown.width ?? 0) * fontScale;
  return (glyphAdvance * fontSize + characterSpacing + (shown.isSpace === true ? wordSpacing : 0)) * horizontalScaling;
}

/** `Tj`/`TJ`: one fragment per glyph of the shown items, the text matrix moving on after each. `runId` is the index of the operator. */
function showGlyphs(
  args: unknown,
  runId: number,
  walk: GlyphWalk,
  isLayerVisible: ((group: unknown) => boolean) | undefined,
): void {
  const items = (Array.isArray(args) ? args[0] : undefined) as unknown[] | undefined;
  if (!Array.isArray(items)) return;
  const { ctm, fontSize, fontName, rise, textRenderMode, horizontalScaling } = walk.stack.current;
  const fontScale = readFontScale(walk, fontName);
  const inSymbolFont = isSymbolFontInWalk(walk, fontName);
  const mcid = walk.markedContent.innermostMcid;
  const isArtifact = walk.markedContent.isInArtifact;
  for (const item of items) {
    if (typeof item === "number") {
      // Kerning of a TJ: a NEGATIVE number moves to the right.
      const tx = (-item / 1000) * fontSize * horizontalScaling;
      walk.textMatrix = composeMatrix(translateMatrix(tx, 0), walk.textMatrix);
      continue;
    }
    const shown = item as GlyphLike;
    if (shown.vmetric !== undefined && shown.vmetric !== null) {
      // A vertical font advances DOWN the page, by an amount this module
      // does not compute: a named abstention, never a guessed position.
      throw new GlyphBuilderAbstention("vertical-writing");
    }
    const textSpaceParameters: Matrix2D = { a: fontSize * horizontalScaling, b: 0, c: 0, d: fontSize, e: 0, f: rise };
    const textRenderingMatrix = composeMatrix(textSpaceParameters, composeMatrix(walk.textMatrix, ctm));
    const origin = applyMatrix(textRenderingMatrix, 0, 0);

    const advance = computeAdvance(shown, fontScale, walk.stack.current);
    const nextTextMatrix = composeMatrix(translateMatrix(advance, 0), walk.textMatrix);
    // The width is the distance between the two origins, not a product:
    // that is what keeps it right under rotation, with no special case.
    const nextOrigin = applyMatrix(composeMatrix(textSpaceParameters, composeMatrix(nextTextMatrix, ctm)), 0, 0);
    const width = Math.hypot(nextOrigin.x - origin.x, nextOrigin.y - origin.y);

    const placed = readPlacedText(shown, inSymbolFont);
    if (placed !== undefined) {
      const riseShift = measureRiseShift(rise, textSpaceParameters, composeMatrix(walk.textMatrix, ctm), origin);
      const height = Math.hypot(textRenderingMatrix.c, textRenderingMatrix.d);
      walk.glyphs.push({
        ...placed,
        x: origin.x,
        y: origin.y,
        width,
        height,
        matrix: textRenderingMatrix,
        runId,
        isStroked: STROKED_TEXT_MODES.has(textRenderMode),
        isSpace: shown.isSpace === true,
        paintCount: 1,
        font: fontName,
        rise: riseShift,
        section: walk.section,
        ...(mcid === undefined ? {} : { mcid }),
        isArtifact,
        ...readGlyphMark(walk, isLayerVisible, textRenderMode, height, origin, nextOrigin, textRenderingMatrix),
      });
      // Its verdict waits for what gets painted: `settleClipGlyphs` gives it at the `Q` that closes its clip.
      if (textRenderMode === CLIP_ONLY_MODE)
        walk.clipGlyphs.push({ index: walk.glyphs.length - 1, depth: walk.depth, paintsAt: walk.paintsSoFar });
    }
    walk.textMatrix = nextTextMatrix;
  }
}

/**
 * Every glyph of the page, in paint order, BEFORE the overpaint merge. With `isLayerVisible` given, a glyph a viewer
 * does not show carries `hiddenReason` (see `GlyphFragment.hiddenReason`); without it nothing is flagged. The marked-content
 * stack is independent of `q`/`Q` (ISO 32000-1 §14.6), so it has its own stack: a `BDC /OC` hides every glyph until
 * its `EMC`, whatever the graphics state does meanwhile.
 */
export function readGlyphs(
  ops: readonly NamedOperator[],
  isLayerVisible?: (group: unknown) => boolean,
  fontScaleOf?: FontScaleOf,
  symbolFontOf?: SymbolFontOf,
): GlyphFragment[] {
  const walk = createGlyphWalk(fontScaleOf, symbolFontOf);
  for (let i = 0; i < ops.length; i++) {
    const { operator, operands } = ops[i]!;
    if (operator === "showText" || operator === "showSpacedText") {
      showGlyphs(operands, i, walk, isLayerVisible);
      continue;
    }
    if (applyOperator(operator, operands, walk, isLayerVisible)) continue;
    if (isUnsupportedTextOperator(operator)) throw new GlyphBuilderAbstention("text-operator", operator);
  }

  settleClipGlyphs(walk, -1);
  return walk.glyphs;
}

/** The walk at the start of a page: the initial graphics state (§8.4.1, black fill §8.6.8), no text object open. */
function createGlyphWalk(fontScaleOf: FontScaleOf | undefined, symbolFontOf: SymbolFontOf | undefined): GlyphWalk {
  return {
    layers: new HiddenLayerStack(),
    stack: new GraphicsStateStack<TextState>({
      ctm: IDENTITY_MATRIX,
      window: undefined,
      fontSize: 0,
      fontName: "",
      rise: 0,
      textRenderMode: 0,
      leading: 0,
      horizontalScaling: 1,
      characterSpacing: 0,
      wordSpacing: 0,
      fillColour: "#000000",
    }),
    textMatrix: IDENTITY_MATRIX,
    lineMatrix: IDENTITY_MATRIX,
    glyphs: [],
    section: 0,
    markedContent: new MarkedContentStack(),
    shelterBoxes: [],
    isShelterListFull: false,
    depth: 0,
    paintsSoFar: 0,
    clipGlyphs: [],
    fontScaleOf,
    fontScales: new Map(),
    symbolFontOf,
    symbolFonts: new Map(),
  };
}

/**
 * A GLYPH IS IDENTIFIED BY ITS CHARACTER AND ITS POSITION.
 *
 * Two marks at the same point are not two characters: they are **one mark
 * painted twice**. This function therefore removes nothing — it applies the
 * definition. The conservation property of `layout/cell-text` holds
 * entirely under this definition, and **there is no exception here to
 * delimit**.
 *
 * **The wording is deliberate.** Written as a "narrow exception", someone
 * would find it one day and widen it — *since the principle is
 * already breached*. Written as the definition of what a glyph IS, it
 * opens nothing.
 *
 * **No restriction of context, and that is intended.** The merge does not
 * only apply to merged cells: two strictly co-located glyphs
 * are a paint duplicate everywhere. Restricting would protect against nothing
 * and add a condition that would have to be explained.
 *
 * **It is the STRICT condition that protects**: same character, same position.
 * Two different characters at the same point, or the same character at distinct
 * points, are never merged — they come out as they are.
 *
 * The position tolerance is 0.01 pt, a hundredth of the PDF point: far
 * below any real typographic gap, and just enough to absorb the
 * noise of a matrix composition. The first occurrence is kept,
 * hence the reading order of the document too.
 */
function collapseOverpaint(glyphs: readonly GlyphFragment[]): GlyphFragment[] {
  const seen = new Map<string, GlyphFragment>();
  const collapsed: GlyphFragment[] = [];
  for (const glyph of glyphs) {
    const key = `${Math.round(glyph.x * 100)}|${Math.round(glyph.y * 100)}|${glyph.text}`;
    const first = seen.get(key);
    if (first === undefined) {
      const kept = { ...glyph };
      seen.set(key, kept);
      collapsed.push(kept);
      continue;
    }
    first.paintCount += 1;
  }
  return collapsed;
}
