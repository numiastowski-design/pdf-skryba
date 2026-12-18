/** Bold and subscripts kept (decisions B and C of the owner, 18/12/2026, after a real page), on the real document. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Inline } from "doc-ir";
import { beforeAll, describe, expect, it } from "vitest";
import { extractPdf } from "../../extractor/pdf";

const FILE = join(
  fileURLToPath(new URL("../../../fixtures", import.meta.url)),
  "pdf/48-Programme-Terminale-Spe-Word2010.pdf",
);

/** Every inline under a value, wherever it stands. */
const inlinesOf = (value: unknown): Inline[] => {
  if (Array.isArray(value)) return value.flatMap(inlinesOf);
  if (value === null || typeof value !== "object") return [];
  const { inlines, ...rest } = value as { inlines?: Inline[] };
  return [...(inlines ?? []), ...Object.values(rest).flatMap(inlinesOf)];
};

describe("48-Programme p5: what its table's words carry", () => {
  let inlines: Inline[] = [];
  beforeAll(async () => {
    const { pages } = await extractPdf(new Uint8Array(readFileSync(FILE)), "fr", { firstPages: 5 });
    inlines = inlinesOf(pages[4]);
  });
  const marked = (mark: "strong" | "sub"): string[] =>
    inlines.filter((inline) => inline.marks?.includes(mark)).map((inline) => inline.text.trim());

  it("🔴 B: the bold words of its cells are bold, the plain ones are not", () => {
    // FAILS WITH (18/12/2026): AssertionError: expected [] to include 'Savoirs'.
    for (const text of ["Savoirs", "Savoir-faire", "Histoire, enjeux et débats"])
      expect(marked("strong")).toContain(text);
    expect(marked("strong").join(" ")).not.toContain("Depuis la révolution industrielle");
  });

  it("🔴 C: the « 2 » of CO2, N2 and H2O is a subscript, and stays glued to its letters", () => {
    // FAILS WITH (18/12/2026): AssertionError: expected [] to include '2'.
    expect(marked("sub")).toContain("2");
    // « CH4, »: the document draws the comma small and lowered, with its digit.
    expect(new Set(marked("sub"))).toEqual(new Set(["2", "4,"]));
    expect(inlines.map((inline) => inline.text).join("")).toContain("composée de N2, CO2 et H2O.");
  });
});
