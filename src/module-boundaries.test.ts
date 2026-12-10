/** Every module of the reader keeps its boundary, and the doors between modules only go down (owner's order of
 *  10/12/2026: a ratchet that keeps the modules fully sealed at all times).
 *   - each module: its files reach only the module, its closed list and no outside rule; outside reaches it by its entry;
 *   - the RATCHET: each module's doors (closed-list files, test exceptions and shared protocol constants) are exactly its count in `MODULE_DOORS`.
 *     One more is refused: a new door is a decision written here, never a fix. One fewer asks to lower the count. A new
 *     module enters with its own count. */
import { readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  boundaryViolations,
  MODULE_BOUNDARIES,
  SOURCE_ROOT,
  sourceFiles,
  staleDoors,
} from "./module-boundaries.test.support";

/** The doors of each module. Each count only goes down. */
const MODULE_DOORS: Readonly<Record<string, number>> = { tables: 17, superscript: 1, columns: 7, paragraphs: 13 };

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
        boundary.sharedLowLevel.length + boundary.testExceptions.length + (boundary.sharedConstants ?? []).length;
      const allowed = MODULE_DOORS[boundary.folder];
      expect(allowed, `${boundary.folder} has no count in MODULE_DOORS`).toBeDefined();
      expect(doors, doors > (allowed ?? 0) ? "a new door is a decision: write it here" : "lower its count").toBe(
        allowed,
      );
    });
  }
});
