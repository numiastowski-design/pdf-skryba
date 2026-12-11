/** NO MARK THE PDF DECLARES REACHES WHAT WE PUBLISH (owner, 09/12/2026, grid trial: keep nothing the word processor or
 *  the PDF declares, geometry, style and grid only; then: learn to recognise with the help of the marks, so that the app
 *  does not use them). The reader still records the structure tree's order (`pdf-source.ts#declaredOrder`) and the
 *  `/Artifact` marks (`PdfTextRun.isArtifact`): the development tools learn from them (`tools/marker-truth.ts`). These
 *  are the doors through which they would reach the layout or the letters control, and each stays shut. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sourceOf = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/gu, "\n");
/** The code of a file without its comments: a door is shut in the code, whatever a comment says about it. */
const codeOf = (file: string): string =>
  sourceOf(file)
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .replace(/^\s*\/\/.*$/gmu, "");

describe("the doors of the declared marks", () => {
  it("the page loop gives no page a declared order, and the letters control no structure order", () => {
    expect(codeOf("./pdf.ts")).not.toMatch(/declaredRank|declaredOrder|structureOrderByPage|noteIds/u);
  });

  it("no figure and no reference run of the letters control reads an /Artifact mark", () => {
    expect(codeOf("../figures/pdf-vector-figures.ts")).not.toMatch(/\.isArtifact\b/u);
    expect(codeOf("./pdf-reference-ours.ts")).not.toMatch(/\.isArtifact\b/u);
  });
});
