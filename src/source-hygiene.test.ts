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
  testImportViolations,
  TOOL_EXCEPTIONS,
  toolViolations,
} from "./source-hygiene.test.support";
import { SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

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
