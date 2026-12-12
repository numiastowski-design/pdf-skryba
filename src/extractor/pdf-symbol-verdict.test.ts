/** The "Symbol" verdict read from the dictionary (`pdf-symbol-verdict.ts`). Repaired on 31/10/2026: the product read the
 *  `name` field of pdf.js, always empty, so it NEVER triggered the translation of private-use points. */
import { describe, expect, it } from "vitest";

import { readFontFacts } from "./pdf-font-objects";
import { declaredSymbolTable, isDeclaredSymbolFont } from "./pdf-symbol-verdict";
import { openPdfObjects } from "./pdf-objects/document";

/** A one-page PDF whose `/F1` is the given font. */
function fontOf(font: string) {
  const bodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    "<< /Length 0 >>\nstream\n\nendstream",
    font,
  ];
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  bodies.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${bodies.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  const bytes = Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
  const doc = openPdfObjects(bytes);
  const fonts = doc.resolveDictionary(doc.readPages()[0]?.resources?.get("Font"));
  const dict = doc.resolveDictionary(fonts?.get("F1"));
  if (dict === undefined) throw new Error("police absente");
  return readFontFacts(doc, dict);
}

describe("declaredSymbolTable: Symbol, Wingdings or none, by the dictionary's /BaseFont (12/12/2026)", () => {
  it("🔴 the font 47-GrandSoissons names « Wing » is Wingdings", () => {
    expect(declaredSymbolTable(fontOf("<< /Type /Font /Subtype /TrueType /BaseFont /Wing >>"))).toBe("wingdings");
  });

  it("a subset Wingdings is Wingdings, a SymbolMT is Symbol, Helvetica and an absent font are none", () => {
    expect(
      declaredSymbolTable(fontOf("<< /Type /Font /Subtype /TrueType /BaseFont /ABCDEF+Wingdings-Regular >>")),
    ).toBe("wingdings");
    expect(declaredSymbolTable(fontOf("<< /Type /Font /Subtype /Type1 /BaseFont /SymbolMT >>"))).toBe("symbol");
    expect(declaredSymbolTable(fontOf("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"))).toBeUndefined();
    expect(declaredSymbolTable(undefined)).toBeUndefined();
  });
});

describe("symbolVerdictOf: the verdict comes from the dictionary", () => {
  it("🔴 recognises a subset SymbolMT — the one that was invisible to the product", () => {
    // 359 fonts of this type in the fixtures; the product detected zero before the repair.
    expect(isDeclaredSymbolFont(fontOf("<< /Type /Font /Subtype /Type1 /BaseFont /BCDJEE+SymbolMT >>"))).toBe(true);
  });

  it("also recognises the style, as `isSymbolFont` does", () => {
    expect(isDeclaredSymbolFont(fontOf("<< /Type /Font /Subtype /Type1 /BaseFont /Symbol,Bold >>"))).toBe(true);
  });

  it("does not take Helvetica for Symbol", () => {
    expect(isDeclaredSymbolFont(fontOf("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"))).toBe(false);
  });

  it("a font without /BaseFont is not Symbol: ignorance, nothing to translate", () => {
    expect(isDeclaredSymbolFont(fontOf("<< /Type /Font /Subtype /Type1 >>"))).toBe(false);
  });

  it("an absent font is not Symbol", () => {
    expect(isDeclaredSymbolFont(undefined)).toBe(false);
  });
});
