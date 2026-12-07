/** The size of the production files: at most `MAX_FILE_CODE_LINES` code lines each, one file one role (review of
 *  07/12/2026: two files already past it, `pdf-table-detector.ts` and `pdf.ts`, kept growing unseen). The files above it
 *  on 07/12/2026 are frozen at their size in `./file-size-baseline.json`, which only goes down: a frozen file that grows
 *  is refused, one that shrinks asks for its entry to be lowered, one back under the limit leaves the baseline.
 *  Production files: every `.ts` under `src/` but the tests, their support files and their fixtures. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const MAX_FILE_CODE_LINES = 400;
const SOURCE_ROOT = join(import.meta.dirname);

/** The code lines of a source: the lines a real TypeScript token touches, so blank lines and comments are left out,
 *  while every line of a multi-line string or template counts. Read with the TypeScript parser, as the publisher's
 *  application counts its own files. */
function codeLines(source: string): number {
  const file = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const lines = new Set<number>();
  const lineOf = (position: number): number => file.getLineAndCharacterOfPosition(position).line;
  const visit = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.JSDoc || node.kind === ts.SyntaxKind.EndOfFileToken) return;
    const children = node.getChildren(file);
    if (children.length > 0) {
      for (const child of children) visit(child);
      return;
    }
    const start = node.getStart(file);
    if (node.end <= start) return;
    for (let line = lineOf(start); line <= lineOf(node.end - 1); line += 1) lines.add(line);
  };
  visit(file);
  return lines.size;
}

/** The production files under `directory`, relative to `src/`, with `/` between folders. */
function productionFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return productionFiles(path);
    const isTest = /\.(test|test\.support|fixture)\.ts$/.test(entry.name) || entry.name.endsWith(".d.ts");
    return entry.name.endsWith(".ts") && !isTest ? [relative(SOURCE_ROOT, path).replaceAll("\\", "/")] : [];
  });
}

describe("the size of the production files", () => {
  it("counts code lines only: comments and blank lines are left out, a multi-line string counts whole", () => {
    // Failure value: 9 (every line of the source counted).
    expect(codeLines("/** A doc. */\n// a note\n\nconst a = 1;\n/* block\n   comment */\nconst b = `x\ny`;\n")).toBe(3);
  });

  it("every production file holds its limit, and the baseline is exactly what the code holds", () => {
    const baseline = JSON.parse(readFileSync(join(SOURCE_ROOT, "file-size-baseline.json"), "utf8")) as Record<
      string,
      number
    >;
    const sizes = Object.fromEntries(
      productionFiles(SOURCE_ROOT).map((file) => [file, codeLines(readFileSync(join(SOURCE_ROOT, file), "utf8"))]),
    );
    const tooLarge = Object.entries(sizes)
      .filter(([file, size]) => size > (baseline[file] ?? MAX_FILE_CODE_LINES))
      .map(([file, size]) => `${file}: ${String(size)} > ${String(baseline[file] ?? MAX_FILE_CODE_LINES)}`);
    const toLower = Object.entries(baseline)
      .filter(([file, frozen]) => sizes[file] === undefined || sizes[file] < frozen)
      .map(([file, frozen]) => {
        const size = sizes[file];
        const target = size === undefined || size <= MAX_FILE_CODE_LINES ? "remove" : String(size);
        return `${file}: ${String(frozen)} -> ${target}`;
      });
    expect(tooLarge, "split the file: one file, one role").toEqual([]);
    expect(toLower, "lower src/file-size-baseline.json to these values").toEqual([]);
  });
});
