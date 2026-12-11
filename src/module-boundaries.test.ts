/** Every module of the reader keeps its boundary, and the doors between modules only go down (owner's order of
 *  10/12/2026: a ratchet that keeps the modules fully sealed at all times).
 *   - each module: its files reach only the module, its closed list and no outside rule; outside reaches it by its entry;
 *   - the RATCHET: each module's doors (closed-list files, type-only doors, test exceptions, shared protocol constants
 *     and rules handed to the first-party entry) are exactly its list in `MODULE_DOORS`. One more is refused: a new
 *     door is a decision written here, never a fix. One fewer asks to take it out. A new module enters with its list.
 *  The reach through files of no module is held by `./module-closure.test.ts`, the sources' hygiene by
 *  `./source-hygiene.test.ts`. */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  boundaryViolations,
  doorsOf,
  MODULE_BOUNDARIES,
  type ModuleBoundary,
  handedOutValueViolations,
  ruleCarrierViolations,
  staleDoors,
  unusedDoors,
} from "./module-boundaries.test.support";
import { fromSource, parsedReader, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

/** The doors of each module, each named by its kind (`doorsOf`), sorted. The list only loses entries: a new door is a
 *  decision written here, never a fix (audit of 11/12/2026: a count let one door be swapped for another unseen). */
const MODULE_DOORS: Readonly<Record<string, readonly string[]>> = {
  tables: [
    "constant-in:IDENTITY_MATRIX",
    "constant-in:MAX_PAGE_SHAPE_POINTS",
    "constant-in:MAX_VISIBLE_MARKS",
    "constant-in:NOT_PAINTED_MODES",
    "constant-in:RECT_RULES",
    "file:cut-words/index.ts",
    "file:extractor/extraction-cost.ts",
    "file:extractor/glyph-positions.ts",
    "file:extractor/glyph-runs.ts",
    "file:extractor/pdf-form-window.ts",
    "file:extractor/pdf-ops.ts",
    "file:extractor/pdf-source.ts",
    "file:extractor/pdf-visible-marks.ts",
    "file:extractor/text-writing-direction.ts",
    "file:images/index.ts",
    "file:layout/index.ts",
    "file:links/index.ts",
    "file:lists/index.ts",
    "file:model/index.ts",
    "file:superscript/index.ts",
    "file:util/index.ts",
    "type-only:extractor/extraction-cost.ts",
  ],
  superscript: ["file:layout/index.ts"],
  util: [],
  layout: [
    "constant-out:positionKey",
    "file:extractor/glyph-positions.ts",
    "file:util/index.ts",
    "type-only:extractor/glyph-positions.ts",
  ],
  model: [
    "file:extractor/extraction-cost.ts",
    "file:extractor/pdf-source.ts",
    "file:layout/index.ts",
    "type-only:extractor/extraction-cost.ts",
    "type-only:extractor/pdf-source.ts",
    "type-only:layout/index.ts",
  ],
  sentences: [],
  columns: [
    "constant-out:PAPER_SHARE",
    "constant-out:proseColumnRules",
    "file:extractor/pdf-source.ts",
    "file:extractor/pdf-visible-marks.ts",
    "file:layout/index.ts",
    "file:model/index.ts",
    "file:util/index.ts",
    "type-only:extractor/pdf-visible-marks.ts",
    "type-only:model/index.ts",
  ],
  paragraphs: [
    "constant-in:CUT_MARK",
    "file:cut-words/index.ts",
    "file:extractor/glyph-positions.ts",
    "file:headings/index.ts",
    "file:layout/index.ts",
    "file:lines/index.ts",
    "file:lists/index.ts",
    "file:model/index.ts",
    "file:sentences/index.ts",
    "file:util/index.ts",
  ],
  lists: ["file:extractor/pdf-visible-marks.ts", "file:layout/index.ts", "file:model/index.ts", "file:util/index.ts"],
  headings: [
    "file:extractor/pdf-source.ts",
    "file:layout/index.ts",
    "file:model/index.ts",
    "file:util/index.ts",
    "published:DEFAULT_HEADING_SIZE_RATIO",
  ],
  furniture: [
    "file:extractor/pdf-source.ts",
    "file:extractor/pdf-visible-marks.ts",
    "file:layout/index.ts",
    "type-only:extractor/pdf-source.ts",
    "type-only:extractor/pdf-visible-marks.ts",
  ],
  reading: [
    "file:columns/index.ts",
    "file:extractor/pdf-source.ts",
    "file:lines/index.ts",
    "file:model/index.ts",
    "file:util/index.ts",
  ],
  lines: [
    "constant-out:PAGE_RUN_RULES",
    "file:extractor/pdf-source.ts",
    "file:extractor/text-writing-direction.ts",
    "file:layout/index.ts",
    "file:lists/index.ts",
    "file:model/index.ts",
    "file:superscript/index.ts",
    "file:util/index.ts",
    "type-only:extractor/pdf-source.ts",
    "type-only:model/index.ts",
  ],
  rows: [
    "file:columns/index.ts",
    "file:extractor/pdf-source.ts",
    "file:extractor/pdf-visible-marks.ts",
    "file:images/index.ts",
    "file:model/index.ts",
    "file:tables/index.ts",
    "file:util/index.ts",
    "type-only:extractor/pdf-source.ts",
    "type-only:extractor/pdf-visible-marks.ts",
    "type-only:model/index.ts",
  ],
  "page-plan": [
    "constant-out:DEFAULT_BAND_LAYOUT",
    "constant-out:DEFAULT_FRAMED_BLOCKS",
    "file:columns/index.ts",
    "file:extractor/pdf-source.ts",
    "file:images/index.ts",
    "file:lines/index.ts",
    "file:model/index.ts",
    "file:paragraphs/index.ts",
    "file:reading/index.ts",
    "file:rows/index.ts",
    "file:util/index.ts",
  ],
  links: [
    "file:extractor/glyph-positions.ts",
    "file:extractor/pdf-source.ts",
    "file:layout/index.ts",
    "file:model/index.ts",
    "published:PUBLISHED_LINK_SCHEME_PATTERN",
    "type-only:extractor/glyph-positions.ts",
    "type-only:extractor/pdf-source.ts",
    "type-only:model/index.ts",
  ],
  "letter-spacing": [
    "file:extractor/glyph-positions.ts",
    "file:extractor/pdf-source.ts",
    "file:layout/index.ts",
    "type-only:extractor/glyph-positions.ts",
    "type-only:extractor/pdf-source.ts",
  ],
  "cut-words": ["constant-out:CUT_MARK"],
  figures: [
    "file:extractor/pdf-source.ts",
    "file:extractor/pdf-visible-marks.ts",
    "file:layout/index.ts",
    "file:util/index.ts",
    "type-only:extractor/pdf-source.ts",
    "type-only:extractor/pdf-visible-marks.ts",
    "type-only:layout/index.ts",
  ],
  "grid-page": [
    "file:lines/index.ts",
    "file:lists/index.ts",
    "file:model/index.ts",
    "file:util/index.ts",
    "type-only:model/index.ts",
  ],
  images: [
    "constant-in:MAX_DOCUMENT_BYTES",
    "constant-out:FULL_PAGE_IMAGE_COVERAGE",
    "constant-out:INLINE_IMAGE_MAX_HEIGHT_RATIO",
    "file:columns/index.ts",
    "file:extractor/pdf-images.ts",
    "file:extractor/pdf-objects/bounds.ts",
    "file:extractor/pdf-source.ts",
    "file:layout/index.ts",
    "file:model/index.ts",
    "file:util/index.ts",
  ],
};

describe("the boundaries of the reader's modules", () => {
  const files = sourceFiles(SOURCE_ROOT);
  for (const boundary of MODULE_BOUNDARIES) {
    it(`${boundary.folder}: no production or test file breaks its boundary`, () => {
      expect(boundaryViolations(boundary, files)).toEqual([]);
    });
    it(`${boundary.folder}: every door of its closed list exists`, () => {
      expect(staleDoors(boundary)).toEqual([]);
      expect(unusedDoors(boundary, files)).toEqual([]);
      expect(ruleCarrierViolations(boundary, files)).toEqual([]);
      expect(handedOutValueViolations(boundary, files)).toEqual([]);
    });
  }

  // Review of 11/12/2026: the test asked for a rules.ts too, and 7 of the 15 modules have none; a module born like
  // `lines/` or `rows/` would have had no guard at all. Any folder with an entry is a module.
  it("every folder holding an index.ts is a listed module", () => {
    const folders = readdirSync(SOURCE_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => readdirSync(join(SOURCE_ROOT, name)).includes("index.ts"));
    expect(folders.filter((name) => !MODULE_BOUNDARIES.some((boundary) => boundary.folder === name))).toEqual([]);
  });

  for (const boundary of MODULE_BOUNDARIES) {
    it(`🔴 ${boundary.folder}: the ratchet, its doors are exactly the ones written in MODULE_DOORS`, () => {
      const allowed = MODULE_DOORS[boundary.folder];
      expect(allowed, `${boundary.folder} has no list in MODULE_DOORS`).toBeDefined();
      expect(
        doorsOf(boundary),
        "a new door is a decision: write it in MODULE_DOORS; a door gone leaves it too",
      ).toEqual(allowed);
    });
  }
  it("🔴 no test outside a module reads its files past the entry: a module is tested through its entry, or by its own tests (11/12/2026)", () => {
    expect(
      MODULE_BOUNDARIES.filter((boundary) => boundary.testExceptions.length > 0).map((boundary) => boundary.folder),
    ).toEqual([]);
  });
  it("MODULE_DOORS lists the modules and nothing else", () => {
    expect(Object.keys(MODULE_DOORS).sort()).toEqual(MODULE_BOUNDARIES.map((boundary) => boundary.folder).sort());
  });
  // Review of 11/12/2026: a namespace import, `export *` or a dynamic import of an entry records no names, so the rule
  // check never ran: `H.DEFAULT_HEADING_SIZE_RATIO` reached any file. An entry is taken by name, or for types only.
  it("🔴 outside a module, its entry is taken by name: a namespace, `export *` or dynamic import is refused", () => {
    const headings = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "headings")!;
    const probe = join(SOURCE_ROOT, "extractor", "probe.ts");
    const verdict = (source: string): string[] => boundaryViolations(headings, [probe], () => source);
    expect(verdict(`import * as H from "../headings";`)).toHaveLength(1);
    expect(verdict(`export * from "../headings";`)).toHaveLength(1);
    expect(verdict(`const H = await import("../headings");`)).toHaveLength(1);
    expect(verdict(`import type * as H from "../headings";`)).toEqual([]);
    expect(verdict(`import { formsHeadingBlock } from "../headings";`)).toEqual([]);
  });
  // Review of 11/12/2026 (medium): inward, `import * as L` from a closed-list file recorded « * » and let `L.SOME_RULE`
  // through; and one list of constants opened both ways, so a constant a module READS could be taken from its entry.
  it("🔴 inside a module, a closed-list file is taken by name too; a constant read in is not given out", () => {
    const plan = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "page-plan")!;
    const links = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "links")!;
    const inside = join(SOURCE_ROOT, "page-plan", "probe.ts");
    const outside = join(SOURCE_ROOT, "extractor", "probe.ts");
    expect(boundaryViolations(plan, [inside], () => `import * as L from "../lines";`)).toHaveLength(1);
    expect(boundaryViolations(plan, [inside], () => `import type * as L from "../lines";`)).toEqual([]);
    expect(boundaryViolations(links, [outside], () => `import { CENTRE_WINDOW } from "../links";`)).toHaveLength(1);
  });
  // Audit of 11/12/2026: a count let one door be swapped for another unseen; the ratchet now names each door.
  it("🔴 the ratchet names each door by its kind: swapping one door for another changes the list", () => {
    const boundary: ModuleBoundary = {
      folder: "probe",
      sharedLowLevel: ["b.ts", "a.ts"],
      typeOnlyDoors: ["a.ts"],
      packages: ["package"],
      testExceptions: ["t.test.ts"],
      sharedConstants: ["K"],
      givenConstants: ["K"],
      publishedRules: ["R"],
    };
    expect(doorsOf(boundary)).toEqual([
      "constant-in:K",
      "constant-out:K",
      "file:a.ts",
      "file:b.ts",
      "published:R",
      "test:t.test.ts",
      "type-only:a.ts",
    ]);
    expect(doorsOf({ ...boundary, sharedLowLevel: ["c.ts", "a.ts"] })).not.toEqual(doorsOf(boundary));
  });
  // Audit of 11/12/2026: a test's `vi.mock` of a module's inner file reached past the entry, counted by no guard.
  it("🔴 a test's vi.mock, vi.doMock or vi.importActual of a module file is an import of it", () => {
    const headings = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "headings")!;
    const probe = join(SOURCE_ROOT, "extractor", "probe.test.ts");
    const verdict = (source: string, boundary = headings): string[] =>
      boundaryViolations(boundary, [probe], () => source);
    expect(verdict(`vi.mock("../headings/heading-sizes");`)).toEqual([
      "extractor/probe.test.ts: reaches headings/heading-sizes.ts past the entry headings/index.ts",
    ]);
    expect(verdict(`vi.doMock("../headings/heading-sizes", () => ({}));`)).toHaveLength(1);
    expect(verdict(`const real = await vi.importActual("../headings/heading-sizes");`)).toHaveLength(1);
    expect(verdict(`vi.mock("../headings");`)).toEqual([]);
    expect(
      verdict(`vi.mock("../headings/heading-sizes");`, { ...headings, testExceptions: ["extractor/probe.test.ts"] }),
    ).toEqual([]);
  });
  // Seal review of 11/12/2026: a door left open after its last use (the drop-cap values handed as a function) failed
  // nothing; a door is used, or it closes.
  // Counter-review of 11/12/2026: each guard that chased a form was bypassed by the next one (a namespace re-export, a
  // two-step alias, a map, an enum, a `let`). The entry now hands out functions, types and its declared doors, nothing
  // else.
  it("🔴 an entry hands out functions, types and its declared doors only", () => {
    const superscript = {
      ...MODULE_BOUNDARIES.find((boundary) => boundary.folder === "superscript")!,
      givenConstants: ["DOOR_RULE"],
    };
    const entry = join(SOURCE_ROOT, "superscript", "index.ts");
    const inner = join(SOURCE_ROOT, "superscript", "probe.ts");
    const verdict = (source: string, entrySource = `export * from "./probe";`): string[] => {
      const sources: Record<string, string> = { [entry]: entrySource, [inner]: source };
      return handedOutValueViolations(superscript, [entry, inner], (path) => sources[path] ?? "");
    };
    expect(verdict(``, `export * as limits from "./probe";`)).toEqual([
      "superscript/index.ts: hands out limits, a whole file at once (export * as)",
    ]);
    expect(verdict(`const raised = MAX_RISE_EM;\nexport const raisedSize = raised;`)).toEqual([
      "superscript/index.ts: hands out the value raisedSize; an entry hands out functions, types and its declared doors",
    ]);
    expect(
      verdict(`const table = new Map([["rise", MAX_RISE_EM]]);\nexport const rise = table.get("rise");`),
    ).toHaveLength(1);
    expect(verdict(`export enum Limits { Gap = 3 }`)).toHaveLength(1);
    expect(verdict(`export let gap = 0;`)).toHaveLength(1);
    expect(verdict(`export class Limits {}`)).toHaveLength(1);
    expect(verdict(`export const { gap } = RULES;`)).toHaveLength(1);
    expect(verdict(`const gap = 0.3;\nexport { gap as size };`)).toHaveLength(1);
    expect(verdict(`export const gap = 0.3;`, `export { gap as size } from "./probe";`)).toHaveLength(1);
    // What applies a rule, the types, and a declared door.
    expect(
      verdict(
        `export function f(): number { return 1; }\nexport const g = (x: number): number => x;\n` +
          `export interface Shape { a: number }\nexport type Size = number;\nexport const DOOR_RULE = 2;`,
      ),
    ).toEqual([]);
    expect(
      verdict(`export const gap = 0.3;\nexport const f = (): number => 1;`, `export { f } from "./probe";`),
    ).toEqual([]);
    expect(verdict(`export const gap = 0.3;`, `export type { Size } from "./probe";`)).toEqual([]);
  });

  // Global review of 11/12/2026: four forms took a superscript rule out under another name, and no guard bit.
  it("🔴 an entry hands out no value that carries a rule under another name", () => {
    const superscript = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "superscript")!;
    const entry = join(SOURCE_ROOT, "superscript", "index.ts");
    const inner = join(SOURCE_ROOT, "superscript", "probe.ts");
    const verdict = (source: string, entrySource = `export * from "./probe";`): string[] => {
      const sources: Record<string, string> = { [entry]: entrySource, [inner]: source };
      return ruleCarrierViolations(superscript, [entry, inner], (path) => sources[path] ?? "");
    };
    expect(verdict(`export const raisedSize = MAX_RISE_EM;`)).toEqual([
      "superscript/probe.ts: raisedSize carries a rule and leaves the module by its entry",
    ]);
    expect(verdict(`export const limits = { ...{ rise: MIN_RISE_EM } };`)).toHaveLength(1);
    expect(verdict(`export class Limits { static readonly gap = GAP_EM; }`)).toHaveLength(1);
    expect(verdict(`export function ratioFor(ratio = MAX_SIZE_RATIO): number { return ratio; }`)).toHaveLength(1);
    // Counter-review of 11/12/2026: a default inside a destructured parameter.
    expect(verdict(`export const f = ({ r = MAX_RISE_EM } = {}): number => r;`)).toHaveLength(1);
    expect(verdict(``, `export const raisedSize = MAX_RISE_EM;`)).toEqual([
      "superscript/index.ts: raisedSize carries a rule and leaves the module by its entry",
    ]);
    // Named re-export, renamed or not.
    expect(
      verdict(`export const raisedSize = MAX_RISE_EM;`, `export { raisedSize as size } from "./probe";`),
    ).toHaveLength(1);
    // A function that applies a rule in its body is how a rule is used; a carrier the entry does not hand out stays in.
    expect(verdict(`export const isRaised = (rise: number): boolean => rise > MAX_RISE_EM;`)).toEqual([]);
    expect(verdict(`export const raisedSize = MAX_RISE_EM;`, `export { isRaised } from "./probe";`)).toEqual([]);
  });

  it("🔴 every door is used: a constant read in or given out, a closed-list file", () => {
    const lines = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "lines")!;
    const probe = join(SOURCE_ROOT, "lines", "probe.ts");
    const reader = join(SOURCE_ROOT, "page-plan", "probe.ts");
    const boundary = {
      ...lines,
      sharedLowLevel: ["util/extent.ts"],
      typeOnlyDoors: [],
      sharedConstants: ["SOME_RULE"],
      givenConstants: ["GIVEN_RULE"],
      testExceptions: ["probe.test.ts"],
      publishedRules: ["PUBLISHED_RULE"],
    };
    const exception = join(SOURCE_ROOT, "probe.test.ts");
    const firstParty = join(SOURCE_ROOT, "lib", "pdf-first-party-reader.ts");
    const sources: Record<string, string> = { [probe]: `export const f = 1;`, [reader]: `export const g = 1;` };
    const all = [probe, reader, exception, firstParty];
    expect(unusedDoors(boundary, all, (path) => sources[path] ?? "")).toEqual([
      "lines: the door constant-in:SOME_RULE is used by no file of the module",
      "lines: the door constant-out:GIVEN_RULE is taken by no file outside the module",
      "lines: the door file:util/extent.ts is used by no file of the module",
      "lines: the door published:PUBLISHED_RULE is taken by no first-party entry",
      "lines: the door test:probe.test.ts reads no file of the module past its entry",
    ]);
    sources[probe] = `import { SOME_RULE } from "../x";\nimport { extentOf } from "../util/extent";`;
    sources[reader] = `import { GIVEN_RULE } from "../lines";`;
    sources[exception] = `import { f } from "./lines/pdf-lines";`;
    sources[firstParty] = `import { PUBLISHED_RULE } from "../lines";`;
    expect(unusedDoors(boundary, all, (path) => sources[path] ?? "")).toEqual([]);
  });
  // Seal review of 11/12/2026: a rule of a package (`doc-ir/internal#RECT_RULES`) was read inside a module unchecked.
  it("🔴 a rule taken from a package is a declared door of the module", () => {
    const tables = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "tables")!;
    const probe = join(SOURCE_ROOT, "tables", "probe.ts");
    const verdict = (source: string, boundary = tables): string[] =>
      boundaryViolations(boundary, [probe], () => source);
    expect(verdict(`import { MAX_PAYLOAD_BYTES } from "doc-ir";`)).toEqual([
      "tables/probe.ts: imports the rule MAX_PAYLOAD_BYTES from the package doc-ir; name it in the module's sharedConstants",
    ]);
    expect(
      verdict(`import { MAX_PAYLOAD_BYTES } from "doc-ir";`, { ...tables, sharedConstants: ["MAX_PAYLOAD_BYTES"] }),
    ).toEqual([]);
    expect(verdict(`import { rectFromBox } from "doc-ir";`)).toEqual([]);
  });
  // Review of 11/12/2026: a type written `typeof import("…")` reached past an entry unseen (erased at run time, but a
  // door all the same: the file's shape leaks to another module).
  it('🔴 a type `import("…")` of a module file is an import of it, for types', () => {
    const headings = MODULE_BOUNDARIES.find((boundary) => boundary.folder === "headings")!;
    const probe = join(SOURCE_ROOT, "extractor", "probe.ts");
    const verdict = (source: string): string[] => boundaryViolations(headings, [probe], () => source);
    expect(verdict(`export type Sizes = typeof import("../headings/heading-sizes");`)).toEqual([
      "extractor/probe.ts: reaches headings/heading-sizes.ts past the entry headings/index.ts",
    ]);
    expect(verdict(`export type H = typeof import("../headings");`)).toEqual([]);
  });
  // A move leaves a mock aimed at the old path: it then mocks nothing, silently (10/12/2026, the lists move: a mock of
  // `../layout/list` survived, caught only because the test called `mockClear`). A mock is an import since the audit of
  // 11/12/2026, so every relative import of a test, mock or not, must reach a file.
  it("🔴 every vi.mock of a relative path reaches a file", () => {
    const parse = parsedReader([]);
    const stale = sourceFiles(SOURCE_ROOT)
      .filter((path) => path.endsWith(".test.ts"))
      .flatMap((path) =>
        parse(path)
          .imports.filter(({ target }) => target !== undefined && !existsSync(join(SOURCE_ROOT, target)))
          .map(({ specifier }) => `${fromSource(path)}: ${specifier}`),
      );
    expect(stale).toEqual([]);
  });
});
