/** Every module of the reader keeps its boundary, and the doors between modules only go down (owner's order of
 *  10/12/2026: a ratchet that keeps the modules fully sealed at all times).
 *   - each module: its files reach only the module, its closed list and no outside rule; outside reaches it by its entry;
 *   - the RATCHET: each module's doors (closed-list files, test exceptions, shared protocol constants and rules handed to the first-party entry) are exactly its count in `MODULE_DOORS`.
 *     One more is refused: a new door is a decision written here, never a fix. One fewer asks to lower the count. A new
 *     module enters with its own count. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  boundaryViolations,
  fromSource,
  MODULE_BOUNDARIES,
  SOURCE_ROOT,
  sourceFiles,
  staleDoors,
} from "./module-boundaries.test.support";

/** A relative path a test mocks, in single or double quotes, bare or in `import(...)` (review of 11/12/2026). */
const MOCKED_PATH = /vi\.(?:do)?[mM]ock\(\s*(?:import\(\s*)?["'](\.[^"']*)["']/g;

/** The doors of each module. Each count only goes down. */
const MODULE_DOORS: Readonly<Record<string, number>> = {
  tables: 17,
  superscript: 1,
  columns: 6,
  paragraphs: 11,
  lists: 4,
  headings: 4,
  furniture: 1,
  reading: 7,
  images: 7,
  figures: 5,
  "cut-words": 1,
  links: 7,
  "page-plan": 17,
};

describe("the boundaries of the reader's modules", () => {
  const files = sourceFiles(SOURCE_ROOT);
  for (const boundary of MODULE_BOUNDARIES) {
    it(`${boundary.folder}: no production or test file breaks its boundary`, () => {
      expect(boundaryViolations(boundary, files)).toEqual([]);
    });
    it(`${boundary.folder}: every door of its closed list exists`, () => {
      expect(staleDoors(boundary)).toEqual([]);
    });
  }

  it("every folder holding an index.ts and a rules.ts is a listed module", () => {
    const folders = readdirSync(SOURCE_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => {
        const inside = readdirSync(join(SOURCE_ROOT, name));
        return inside.includes("index.ts") && inside.includes("rules.ts");
      });
    expect(folders.filter((name) => !MODULE_BOUNDARIES.some((boundary) => boundary.folder === name))).toEqual([]);
  });

  for (const boundary of MODULE_BOUNDARIES) {
    it(`🔴 ${boundary.folder}: the ratchet, its doors only go down`, () => {
      const doors =
        boundary.sharedLowLevel.length +
        boundary.testExceptions.length +
        (boundary.sharedConstants ?? []).length +
        (boundary.givenConstants ?? []).length +
        (boundary.publishedRules ?? []).length;
      const allowed = MODULE_DOORS[boundary.folder];
      expect(allowed, `${boundary.folder} has no count in MODULE_DOORS`).toBeDefined();
      expect(doors, doors > (allowed ?? 0) ? "a new door is a decision: write it here" : "lower its count").toBe(
        allowed,
      );
    });
  }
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
    expect(boundaryViolations(plan, [inside], () => `import * as L from "../extractor/pdf-lines";`)).toHaveLength(1);
    expect(boundaryViolations(plan, [inside], () => `import type * as L from "../extractor/pdf-lines";`)).toEqual([]);
    expect(boundaryViolations(links, [outside], () => `import { CENTRE_WINDOW } from "../links";`)).toHaveLength(1);
  });
  // A move leaves a mock aimed at the old path: it then mocks nothing, silently (10/12/2026, the lists move: a mock of
  // `../layout/list` survived, caught only because the test called `mockClear`).
  it("🔴 every vi.mock of a relative path reaches a file", () => {
    const stale = sourceFiles(SOURCE_ROOT)
      .filter((path) => path.endsWith(".test.ts"))
      .flatMap((path) =>
        [...readFileSync(path, "utf8").matchAll(MOCKED_PATH)]
          .map((match) => match[1]!)
          .filter((specifier) => {
            const base = resolve(dirname(path), specifier);
            return ![`${base}.ts`, join(base, "index.ts")].some((candidate) => existsSync(candidate));
          })
          .map((specifier) => `${fromSource(path)}: ${specifier}`),
      );
    expect(stale).toEqual([]);
  });
});
