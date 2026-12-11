/** What every guard of the modules takes for granted about the sources (`./source-hygiene.test.support.ts`): the
 *  guard's own behaviour on in-memory files first, then the tree. */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MODULE_BOUNDARIES } from "./module-boundaries.test.support";
import {
  DATA_FILES,
  everyFile,
  foreignFiles,
  LOOSE_LOADS_ALLOWED,
  looseLoadViolations,
  REPOSITORY_ROOT,
  renameViolations,
  specifierViolations,
  unnamedRuleViolations,
  testImportViolations,
  TOOL_EXCEPTIONS,
  toolViolations,
} from "./source-hygiene.test.support";
import { isTest, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

const probe = join(SOURCE_ROOT, "extractor", "probe.ts");

describe("the guard of the sources", () => {
  it("🔴 (4) an import(...) of a template or computed path, and a require(...), are refused", () => {
    const verdict = (source: string, allowed: string[] = []): string[] =>
      looseLoadViolations([probe], () => source, allowed);
    expect(verdict("const m = await import(`./pdf-ops`);")).toHaveLength(1);
    expect(verdict(`const m = await import("./" + name);`)).toHaveLength(1);
    expect(verdict(`const m = require("./pdf-ops");`)).toEqual([
      "src/extractor/probe.ts, line 1: require(...): a load is a plain string",
    ]);
    expect(verdict(`const m = await import("./pdf-ops");`)).toEqual([]);
    expect(verdict(`const m = require("./pdf-ops");`, ["extractor/probe.ts"])).toEqual([]);
  });

  it("🔴 (5) only TypeScript sources and the listed data files", () => {
    expect(foreignFiles(["a.ts", "b.js", "c.mts", "d.cts", "e.tsx", "f.d.ts", "g.json", "h.json"], ["g.json"])).toEqual(
      ["b.js", "c.mts", "d.cts", "e.tsx", "f.d.ts", "h.json"],
    );
  });

  it("🔴 (6) a production file imports no test file nor test support", () => {
    const test = join(SOURCE_ROOT, "extractor", "probe.test.ts");
    expect(testImportViolations([probe], () => `import { flat } from "./pdf-flat.test.support";`)).toEqual([
      "src/extractor/probe.ts: a production file imports the test file extractor/pdf-flat.test.support.ts",
    ]);
    expect(testImportViolations([probe], () => `import "./pdf.test";`)).toHaveLength(1);
    expect(testImportViolations([probe], () => `import type { Flat } from "./pdf-flat.test.support";`)).toHaveLength(1);
    expect(testImportViolations([test], () => `import { flat } from "./pdf-flat.test.support";`)).toEqual([]);
  });

  it("🔴 (8) a development tool reaches a module through its entry", () => {
    const tool = join(REPOSITORY_ROOT, "tools", "probe.ts");
    const verdict = (source: string, exceptions: string[] = []): string[] =>
      toolViolations(MODULE_BOUNDARIES, [tool], () => source, exceptions);
    expect(verdict(`import { figureLabels } from "../src/figures/figure-labels";`)).toEqual([
      "tools/probe.ts -> figures/figure-labels.ts: a tool reaches a module through its entry",
    ]);
    expect(verdict(`import { tableBoxesOf } from "../src/figures";`)).toEqual([]);
    expect(
      verdict(`import { figureLabels } from "../src/figures/figure-labels";`, [
        "tools/probe.ts -> figures/figure-labels.ts",
      ]),
    ).toEqual([]);
  });
});

// Review of 11/12/2026: `export { MAX_LEVELS as maxLevels }` let a rule out under a name no guard reads as a rule, and a
// default export did the same; a `.js` specifier reached no file the guards read, and a wrong case passed on Windows.
describe("the guard of names and paths", () => {
  const probe = join(SOURCE_ROOT, "headings", "probe.ts");
  it("🔴 (9) a rule keeps its name: no renaming to another kind of name, no default export", () => {
    const verdict = (source: string): string[] => renameViolations([probe], () => source);
    expect(verdict(`export { MAX_LEVELS as maxLevels } from "./heading-sizes";`)).toEqual([
      "src/headings/probe.ts: renames the rule MAX_LEVELS to maxLevels",
    ]);
    expect(verdict(`import { MAX_LEVELS as levels } from "./heading-sizes";`)).toHaveLength(1);
    expect(verdict(`const A = 3;\nexport default A;`)).toEqual(["src/headings/probe.ts: a default export"]);
    expect(verdict(`export default function f() {}`)).toHaveLength(1);
    expect(verdict(`import { EXCEPTIONS as EN_EXCEPTIONS } from "./hyphenation-en";`)).toEqual([]);
    expect(verdict(`export { reseat as reseatCells } from "./x";`)).toEqual([]);
  });
  it("🔴 (11) a constant holding a decision is named as a rule (SCREAMING_CASE)", () => {
    const verdict = (source: string): string[] => unnamedRuleViolations([probe], () => source);
    expect(verdict(`export const dropCapRatio = 2;`)).toEqual([
      "src/headings/probe.ts: dropCapRatio holds a decision under a name that is not a rule's",
    ]);
    expect(verdict(`const reseat = { gapEm: 0.3 };`)).toHaveLength(1);
    expect(verdict(`const word = /a+/u;`)).toHaveLength(1);
    // Counter-review of 11/12/2026: the number itself decides, whatever form wraps it.
    expect(verdict(`export const gap = Math.max(0.3, 0);`)).toHaveLength(1);
    expect(verdict(`export const gap = true ? 0.3 : 0;`)).toHaveLength(1);
    expect(verdict(`export const { gap } = { gap: 0.3 };`)).toEqual([
      "src/headings/probe.ts: gap holds a decision under a name that is not a rule's",
    ]);
    // A threshold inside a function is how a function decides, not a constant.
    expect(verdict(`export const f = (x: number): boolean => x > 0.3;`)).toEqual([]);
    expect(verdict(`export const DROP_CAP_RATIO = 2;`)).toEqual([]);
    expect(
      verdict(`const origin = { x: 0, y: 0 };\nconst label = "x";\nconst f = (x: number): number => x * 2;`),
    ).toEqual([]);
  });
  it("🔴 (10) a relative path is written without extension and reaches a file with its exact case", () => {
    const verdict = (source: string): string[] => specifierViolations([probe], () => source);
    expect(verdict(`import { f } from "./heading-sizes.js";`)).toEqual([
      "src/headings/probe.ts: ./heading-sizes.js carries an extension",
    ]);
    expect(verdict(`import data from "../../package.json";`)).toHaveLength(1);
    expect(verdict(`import { f } from "./Heading-sizes";`)).toEqual([
      "src/headings/probe.ts: ./Heading-sizes reaches no file with this exact case",
    ]);
    expect(verdict(`import { f } from "./heading-sizes";`)).toEqual([]);
    expect(verdict(`import { f } from "../lines";`)).toEqual([]);
  });
});

describe("the sources of the package", () => {
  const sources = sourceFiles(SOURCE_ROOT);
  it("🔴 (4) every load in src/ is a plain string, but for the reasoned list", () => {
    expect(looseLoadViolations(sources)).toEqual([]);
    expect(
      LOOSE_LOADS_ALLOWED.filter((file) => looseLoadViolations([join(SOURCE_ROOT, file)], undefined, []).length === 0),
      "this file no longer loads a computed path: take it out of LOOSE_LOADS_ALLOWED",
    ).toEqual([]);
  });
  it("🔴 (5) src/ holds TypeScript sources and the listed data files only", () => {
    const all = everyFile(SOURCE_ROOT);
    expect(foreignFiles(all)).toEqual([]);
    expect(
      DATA_FILES.filter((file) => !all.includes(file)),
      "a data file is gone: take it out",
    ).toEqual([]);
  });
  it("🔴 (6) no production file imports a test file", () => {
    expect(testImportViolations(sources)).toEqual([]);
  });
  const withTools = [
    ...sources,
    ...["tools", "scripts"]
      .map((folder) => join(REPOSITORY_ROOT, folder))
      .filter((folder) => existsSync(folder))
      .flatMap((folder) => sourceFiles(folder)),
  ];
  it("🔴 (9) no rule renamed, no default export, in src/, tools/ and scripts/", () => {
    expect(renameViolations(withTools)).toEqual([]);
  });
  it("🔴 (11) every constant holding a decision in src/ is named as a rule", () => {
    expect(unnamedRuleViolations(sources.filter((path) => !isTest(path)))).toEqual([]);
  });
  it("🔴 (10) every relative path is written without extension, with its exact case, in src/, tools/ and scripts/", () => {
    expect(specifierViolations(withTools)).toEqual([]);
  });
  it("🔴 (8) tools/ and scripts/ reach a module through its entry, but for the reasoned list", () => {
    const tools = ["tools", "scripts"]
      .map((folder) => join(REPOSITORY_ROOT, folder))
      .filter((folder) => existsSync(folder))
      .flatMap((folder) => sourceFiles(folder));
    expect(toolViolations(MODULE_BOUNDARIES, tools)).toEqual([]);
    const unlisted = toolViolations(MODULE_BOUNDARIES, tools, undefined, []);
    expect(
      TOOL_EXCEPTIONS.filter((edge) => !unlisted.some((line) => line.startsWith(`${edge}:`))),
      "this import is gone: take it out of TOOL_EXCEPTIONS",
    ).toEqual([]);
  });
});
