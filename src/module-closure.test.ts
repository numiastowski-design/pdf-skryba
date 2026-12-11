/** The run-time reach of each module through the files of no module (`./module-closure.test.support.ts`): the guard's
 *  own behaviour on in-memory files first, then the tree. */
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MODULE_BOUNDARIES, type ModuleBoundary } from "./module-boundaries.test.support";
import {
  closureViolations,
  decoderStageDrift,
  SHARED_DECISION_FILES,
  sharedDecisionViolations,
} from "./module-closure.test.support";
import { fromSource, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

const moduleNamed = (folder: string): ModuleBoundary =>
  MODULE_BOUNDARIES.find((boundary) => boundary.folder === folder)!;
const tables = moduleNamed("tables");
const reading = moduleNamed("reading");

/** In-memory sources, keyed by their path relative to `src/`. */
const inMemory = (sources: Record<string, string>): { files: string[]; read: (path: string) => string } => ({
  files: Object.keys(sources).map((file) => join(SOURCE_ROOT, file)),
  read: (path) => sources[fromSource(path)] ?? "",
});

describe("the guard of the modules' run-time reach", () => {
  it("🔴 (1) a module that reaches another one at run time through a file of no module names it", () => {
    const verdict = (hop: string, boundary = tables): string[] => {
      const { files, read } = inMemory({
        "tables/probe.ts": `import { hop } from "../extractor/probe-hop";`,
        "extractor/probe-hop.ts": hop,
      });
      return closureViolations([boundary, reading], files, read);
    };
    const named = [...tables.sharedLowLevel, "reading/index.ts"];
    expect(verdict(`import { readingOrder } from "../reading";`)).toEqual([
      "tables: reaches reading/index.ts at run time through tables/probe.ts -> extractor/probe-hop.ts -> " +
        "reading/index.ts; name it in its closed list",
    ]);
    expect(verdict(`import type { ReadingZone } from "../reading";`)).toEqual([]);
    expect(verdict(`import { readingOrder } from "../reading";`, { ...tables, sharedLowLevel: named })).toEqual([]);
    expect(
      verdict(`import { readingOrder } from "../reading";`, {
        ...tables,
        sharedLowLevel: named,
        typeOnlyDoors: ["reading/index.ts"],
      }),
    ).toHaveLength(1);
  });

  it("🔴 (1) the walk stops at the decoder stage, so a decoder file imports no module", () => {
    const { files, read } = inMemory({ "extractor/pdf-ops.ts": `import { readingOrder } from "../reading";` });
    expect(closureViolations([tables, reading], files, read)).toEqual([
      "extractor/pdf-ops.ts: the decoder stage imports reading/index.ts at run time; it reads no module",
    ]);
  });

  it("🔴 (2) a file of no module that holds decisions is reached by one module at most", () => {
    const verdict = (
      declarations: string,
      {
        file = "extractor/probe-rule.ts",
        typeOnly = false,
        allowed = {} as Readonly<Record<string, readonly string[]>>,
      } = {},
    ): string[] => {
      const specifier = `../${file.replace(/\.ts$/, "")}`;
      const { files, read } = inMemory({
        "tables/probe.ts": `import { f } from "${specifier}";`,
        "reading/probe.ts": `import ${typeOnly ? "type " : ""}{ f } from "${specifier}";`,
        [file]: declarations,
      });
      return sharedDecisionViolations([tables, reading], files, read, allowed);
    };
    expect(verdict(`const MAX_THING = 3;\nexport const f = 1;`)).toEqual([
      "extractor/probe-rule.ts: holds 3, MAX_THING and is reached by reading, tables",
    ]);
    expect(verdict(`const WORD = /a+/u;\nexport const f = 1;`)).toHaveLength(1);
    expect(verdict(`const HALF = 1 / 2;\nexport const f = 1;`)).toHaveLength(1);
    expect(verdict(`const NAME = "x";\nexport const f = 1;`)).toEqual([]);
    // Review of 11/12/2026: thresholds bundled in an object, an array or a set are decisions too.
    expect(verdict(`const RESEAT = { gapEm: 0.3, maxEm: 4 } as const;\nexport const f = 1;`)).toHaveLength(1);
    expect(verdict(`const STEPS = [0.5, 1, 2];\nexport const f = 1;`)).toHaveLength(1);
    expect(verdict(`const SIZES = new Set([8, 10]);\nexport const f = 1;`)).toHaveLength(1);
    expect(verdict(`const LABELS = { a: "x", b: "y" };\nexport const f = 1;`)).toEqual([]);
    expect(verdict(`const RESEAT = Object.freeze({ gapEm: 0.3 });\nexport const f = 1;`)).toHaveLength(1);
    // Seal review of 11/12/2026: a decision in any form is a number written in the file, wherever it sits.
    expect(verdict(`export const f = (x: number): boolean => x > 0.3;`)).toEqual([
      "extractor/probe-rule.ts: holds 0.3 and is reached by reading, tables",
    ]);
    expect(verdict(`export class f { static gap = 4; }`)).toHaveLength(1);
    expect(verdict(`export enum f { A = 3 }`)).toHaveLength(1);
    expect(verdict(`const rules = make({ gapEm: 0.25 });\nexport const f = rules;`)).toHaveLength(1);
    expect(verdict(`export const f = (x: number): number => x * 2 + 1 - 0;`)).toHaveLength(1);
    expect(verdict(`export const f = (x: number): number => x + 1 - 0;`)).toEqual([]);
    expect(verdict(`const MAX_THING = 3;`, { typeOnly: true })).toEqual([]);
    // Seal review of 11/12/2026: an allowance names the numbers it lets through, never the whole file.
    const allowed = { "extractor/probe-rule.ts": ["2"] };
    expect(verdict(`export const f = (x: number): number => x / 2;`, { allowed })).toEqual([]);
    expect(verdict(`const BASELINE_EM = 0.3;\nexport const f = (x: number): number => x / 2;`, { allowed })).toEqual([
      "extractor/probe-rule.ts: holds 0.3, BASELINE_EM and is reached by reading, tables",
    ]);
    expect(verdict(`const MAX_THING = 3;`, { file: "extractor/pdf-ops.ts" })).toEqual([]);
  });
});

describe("the run-time reach of the reader's modules", () => {
  const files = sourceFiles(SOURCE_ROOT);
  it("🔴 (1) every module a module reaches at run time through files of no module is named in its closed list", () => {
    expect(closureViolations(MODULE_BOUNDARIES, files)).toEqual([]);
  });
  it("🔴 (2) no file of no module, outside the decoder, shares its decisions between modules", () => {
    expect(sharedDecisionViolations(MODULE_BOUNDARIES, files)).toEqual([]);
    const stillShared = sharedDecisionViolations(MODULE_BOUNDARIES, files, undefined, {});
    expect(
      Object.keys(SHARED_DECISION_FILES).filter((file) => !stillShared.some((line) => line.startsWith(`${file}:`))),
      "this file is no longer shared: take it out of SHARED_DECISION_FILES",
    ).toEqual([]);
  });
  it("the decoder stage is exactly the run-time closure of its entry", () => {
    expect(decoderStageDrift(files)).toEqual([]);
  });
});
