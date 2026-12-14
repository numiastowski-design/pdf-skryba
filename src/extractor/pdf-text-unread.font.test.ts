/**
 * The `font` reason of `pdf-text-unread` (17/11/2026): a font whose table cannot be read gets NO stand-in table. The page
 * keeps the text of its other fonts, only the words of that font are missing, and the reading says on which pages. The
 * failure is injected where a font's table is read (`pdf-fonts/to-unicode.ts#readToUnicode` throws a NATIVE error when
 * the CMap carries a marker); the Adobe predefined CMap is a real trigger, no mock.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import type { DocumentNotice } from "doc-ir";
import type { PdfTextUnreadReason as PdfLightReason } from "../lib/pdf-light";
import type { ReplacementSource } from "./fake-replacement-source.test.support";

const CLIENT_MARKER = "uniqclientmarkerfromthefont";

const state = vi.hoisted(() => ({ armed: true }));

vi.mock("./pdf-fonts/to-unicode", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./pdf-fonts/to-unicode")>();
  return {
    ...actual,
    readToUnicode: (data: Uint8Array) => {
      if (state.armed && Buffer.from(data).toString("latin1").includes("FONTFAIL"))
        throw new TypeError("boom uniqclientmarkerfromthefont");
      return actual.readToUnicode(data);
    },
  };
});

import { extractPdf } from "./pdf";
import { extractPdfReplacingPages } from "./replaced-pages.test.support";

/** The letters only the unreadable font paints: none of them is in the text of the readable font. */
const LOST_LETTERS = ["Q", "X", "Z", "J"];
const KEPT_TEXT = "Kept words";

/** How the unreadable font (`/FX`) is painted on a font page, by the content stream the page carries. `FH` is a plain
 *  Helvetica the page also declares.
 *  - shown: `BT /FX 12 Tf 40 600 Td (QXZJ) Tj ET`
 *  - selected-only: `BT /FX 12 Tf ET`
 *  - none: an empty stream
 *  - off-layer: optional content switched OFF (ISO 32000-1 §8.11), `/MC0` naming the layer the catalog turns off:
 *    `/OC /MC0 BDC BT /FX 12 Tf 40 600 Td (QXZJ) Tj ET EMC`
 *  - invisible-mode: text rendering mode 3, neither filled nor stroked: `BT 3 Tr /FX 12 Tf 40 600 Td (QXZJ) Tj ET`
 *  - all-invisible: EVERY glyph of the page in mode 3, readable words and unreadable ones alike, so the reader keeps the
 *    page's text (`pdf-hidden-text.ts#shouldDropModeHidden`, the rule written for an OCR layer); no picture under it:
 *    `BT 3 Tr /FH 12 Tf 40 700 Td (Scanned words) Tj /FX 12 Tf 0 -40 Td (QXZJ) Tj ET`
 *  - invisible-and-visible: the font painted once invisible, once visible: `BT 3 Tr /FX 12 Tf 40 600 Td (QX) Tj 0 Tr 0 -40 Td (ZJ) Tj ET`
 *  - white: filled white on the bare page: `1 1 1 rg BT /FX 12 Tf 40 600 Td (QXZJ) Tj ET 0 0 0 rg`
 *  - tiny: below the smallest height a viewer shows: `BT /FX 0.1 Tf 40 600 Td (QXZJ) Tj ET`
 *  - clip-unpainted: mode 7 (clip only) with nothing painted through it before its `Q`:
 *    `q BT 7 Tr /FX 12 Tf 40 600 Td (QXZJ) Tj ET Q` */
type Shown =
  | "shown"
  | "selected-only"
  | "none"
  | "off-layer"
  | "invisible-mode"
  | "all-invisible"
  | "invisible-and-visible"
  | "white"
  | "tiny"
  | "clip-unpainted";

/** A page painting `KEPT_TEXT` in Helvetica; on `fontPages` (1-based) a second font is declared, and painted per `shown`:
 *  « failing-table », a Type1 Helvetica-Bold whose `/ToUnicode` maps Q X Z J to themselves and carries `CLIENT_MARKER`
 *  (the mock above makes its reading throw); « predefined-cmap », a Type0 MS-Mincho on `90ms-RKSJ-H`. Built with a PDF
 *  writer, then frozen (14/12/2026). */
const twoFonts = (
  pageCount: number,
  fontPages: readonly number[],
  second: "failing-table" | "predefined-cmap",
  shown: Shown = "shown",
  keptOnFontPages = true,
): Uint8Array =>
  builtPdf(
    "pdf-text-unread.font",
    `${pageCount} pages, second font on ${fontPages.join("+")}, ${second}, ${shown}${keptOnFontPages ? "" : ", nothing kept on its pages"}`,
  );

const unreadOf = (notices: readonly DocumentNotice[] | undefined) =>
  (notices ?? []).filter((notice) => notice.kind === "pdf-text-unread");

/** The reason is published by both libraries' entry points, as `PictureRefusal` is (held by the type checker). */
const FONT_REASON: PdfLightReason = "font";

describe("pdf-text-unread, reason `font`: a font that cannot be read loses its words, and says on which pages", () => {
  beforeEach(() => {
    state.armed = true;
  });

  it("witness: the same file whose table reads is published whole, with no notice", async () => {
    state.armed = false;
    const result = await extractPdf(twoFonts(3, [2], "failing-table"));
    expect(unreadOf(result.notices)).toEqual([]);
    expect(JSON.stringify(result.pages[1])).toContain("QXZJ");
  }, 60_000);

  it("🔴 a native error reading the table of one of two fonts: the other font's text is published, the notice says `font` on page 2", async () => {
    const result = await extractPdf(twoFonts(3, [2], "failing-table"));
    expect(unreadOf(result.notices)).toEqual([
      { kind: "pdf-text-unread", reason: FONT_REASON, count: 1, pages: [{ from: 2, to: 2 }], more: 0 },
    ]);
    const page2 = JSON.stringify(result.pages[1]);
    expect(page2).toContain(`${KEPT_TEXT} 2`);
    // No stand-in table: not one letter of the unreadable font is published, nor invented.
    for (const letter of LOST_LETTERS) expect(page2).not.toContain(letter);
  }, 60_000);

  it("🔴 the marker in the error's message reaches no notice and no published text", async () => {
    const result = await extractPdf(twoFonts(3, [2], "failing-table"));
    expect(unreadOf(result.notices)).toHaveLength(1);
    expect(JSON.stringify(result.notices ?? [])).not.toContain(CLIENT_MARKER);
    expect(JSON.stringify(result.notices ?? [])).not.toContain("boom");
    expect(JSON.stringify(result.pages)).not.toContain(CLIENT_MARKER);
  }, 60_000);

  it("🔴 a Type0 font on an Adobe predefined CMap we do not read (`90ms-RKSJ-H`, no mock) is `font` too", async () => {
    state.armed = false;
    const result = await extractPdf(twoFonts(3, [1, 3], "predefined-cmap"));
    expect(unreadOf(result.notices)).toEqual([
      {
        kind: "pdf-text-unread",
        reason: "font",
        count: 2,
        pages: [
          { from: 1, to: 1 },
          { from: 3, to: 3 },
        ],
        more: 0,
      },
    ]);
    expect(JSON.stringify(result.pages[0])).toContain(`${KEPT_TEXT} 1`);
  }, 60_000);

  it.each([
    ["selected by `Tf` but never painted", "selected-only"],
    ["declared in the resources only", "none"],
  ] as [string, Shown][])(
    "a page where that font is %s: no glyph of it shown, no notice",
    async (_name, shown) => {
      const result = await extractPdf(twoFonts(3, [2], "failing-table", shown));
      expect(unreadOf(result.notices)).toEqual([]);
    },
    60_000,
  );

  // 17/11/2026: nothing invisible in the source is published NOR expected. The `font` notice counts a glyph of the unreadable
  // font only when the reader's own filter for the published text would have kept it.
  const INVISIBLE: [string, Shown][] = [
    ["on an optional-content layer switched OFF", "off-layer"],
    ["in text rendering mode 3, beside visible text", "invisible-mode"],
    ["filled white on the bare page", "white"],
    ["below the smallest visible height, beside visible text", "tiny"],
    ["in mode 7 with nothing painted through it", "clip-unpainted"],
  ];

  it.each(INVISIBLE)(
    "witness: a READABLE font painted %s is not published (the fixture exercises the filter)",
    async (_name, shown) => {
      state.armed = false;
      const result = await extractPdf(twoFonts(3, [2], "failing-table", shown));
      expect(JSON.stringify(result.pages[1])).toContain(`${KEPT_TEXT} 2`);
      expect(JSON.stringify(result.pages[1])).not.toContain("QXZJ");
    },
    60_000,
  );

  it.each(INVISIBLE)(
    "🔴 the unreadable font painted %s raises no notice: it would not have been published",
    async (_name, shown) => {
      // Failure value: the notice `font` on page 2, what the reading of the raw operators gave.
      const result = await extractPdf(twoFonts(3, [2], "failing-table", shown));
      expect(unreadOf(result.notices)).toEqual([]);
    },
    60_000,
  );

  it("a page whose EVERY glyph is in mode 3 keeps its text, so the unreadable font there raises the notice", async () => {
    state.armed = false;
    const readable = await extractPdf(twoFonts(3, [2], "failing-table", "all-invisible", false));
    // Witness: with a readable font, these mode 3 words ARE published.
    expect(JSON.stringify(readable.pages[1])).toContain("QXZJ");
    state.armed = true;
    const result = await extractPdf(twoFonts(3, [2], "failing-table", "all-invisible", false));
    expect(unreadOf(result.notices)).toEqual([
      { kind: "pdf-text-unread", reason: "font", count: 1, pages: [{ from: 2, to: 2 }], more: 0 },
    ]);
  }, 60_000);

  it("the unreadable font painted once invisible and once visible on a page: the notice", async () => {
    const result = await extractPdf(twoFonts(3, [2], "failing-table", "invisible-and-visible"));
    expect(unreadOf(result.notices)).toEqual([
      { kind: "pdf-text-unread", reason: "font", count: 1, pages: [{ from: 2, to: 2 }], more: 0 },
    ]);
  }, 60_000);

  it("a page whose only text is in that font, read elsewhere, leaves the notice; without the replacement it stays", async () => {
    const elsewhere: ReplacementSource = {
      readPages: () => Promise.resolve([{ text: "Read elsewhere" }]),
    };
    const bytes = twoFonts(3, [2], "failing-table", "shown", false);
    expect(unreadOf((await extractPdfReplacingPages(bytes, elsewhere, { shouldReplacePages: true })).notices)).toEqual(
      [],
    );
    expect(unreadOf((await extractPdfReplacingPages(bytes, elsewhere, { shouldReplacePages: false })).notices)).toEqual(
      [{ kind: "pdf-text-unread", reason: "font", count: 1, pages: [{ from: 2, to: 2 }], more: 0 }],
    );
  }, 60_000);
});
