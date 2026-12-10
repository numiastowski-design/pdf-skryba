/** Every module of the reader keeps its boundary, and the doors between modules only go down (owner's order of
 *  10/12/2026: a ratchet that keeps the modules fully sealed at all times).
 *   - each module: its files reach only the module, its closed list and no outside rule; outside reaches it by its entry;
 *   - the RATCHET: the doors of all modules together (closed-list files and test exceptions) are exactly `MODULE_DOORS`.
 *     One more is refused: a new door is a decision written here, never a fix. One fewer asks to lower the number. */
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

/** The doors of all modules together. Only goes down. */
const MODULE_DOORS = 18;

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

  it("🔴 the ratchet: the doors between modules only go down", () => {
    const doors = MODULE_BOUNDARIES.reduce(
      (total, boundary) => total + boundary.sharedLowLevel.length + boundary.testExceptions.length,
      0,
    );
    expect(doors, doors > MODULE_DOORS ? "a new door is a decision: write it here" : "lower MODULE_DOORS").toBe(
      MODULE_DOORS,
    );
  });
});
