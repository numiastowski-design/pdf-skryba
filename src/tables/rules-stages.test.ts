/** The tables' rules are split by stage (11/12/2026, the seal audit): `./rules.ts` holds only what two stages or more
 *  share (detect, refine, coordinates, render), and each stage's own `rules.ts` is read by that stage alone, so tuning
 *  the cell rendering can never move the grid detection. Read on the files, imports parsed by the TypeScript API. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const TABLES = join(__dirname);
const STAGES = ["coordinates", "detect", "ir", "refine", "render"] as const;

const sourcesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return entry.name.endsWith(".ts") && !entry.name.includes(".test") ? [path] : [];
  });

/** Each import and `export … from` of `file`: the module path and the names it takes, by their exported name (an alias
 *  hides nothing). */
const importsOf = (file: string): { from: string; names: string[] }[] => {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const exportedName = (element: ts.ImportSpecifier | ts.ExportSpecifier): string =>
    (element.propertyName ?? element.name).text;
  return source.statements.flatMap((statement) => {
    if (ts.isImportDeclaration(statement)) {
      const bindings = statement.importClause?.namedBindings;
      const names = bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements.map(exportedName) : [];
      return [{ from: (statement.moduleSpecifier as ts.StringLiteral).text, names }];
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) {
      const clause = statement.exportClause;
      const names = clause !== undefined && ts.isNamedExports(clause) ? clause.elements.map(exportedName) : [];
      return [{ from: (statement.moduleSpecifier as ts.StringLiteral).text, names }];
    }
    return [];
  });
};

/** The stage of a file: its first folder under `tables/`; a file at the root (the entry) is no stage. */
const stageOf = (file: string): string | undefined => {
  const parts = relative(TABLES, file).split(/[\\/]/);
  return parts.length > 1 ? parts[0] : undefined;
};
const sharedRuleNames = (): string[] => {
  const source = ts.createSourceFile(
    "rules.ts",
    readFileSync(join(TABLES, "rules.ts"), "utf8"),
    ts.ScriptTarget.Latest,
  );
  return source.statements
    .filter(ts.isVariableStatement)
    .filter((statement) => statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true)
    .flatMap((statement) => statement.declarationList.declarations.map((d) => (d.name as ts.Identifier).text));
};
const files = sourcesUnder(TABLES);

describe("the tables' rules, split by stage", () => {
  it("every rule of `tables/rules.ts` is read by two stages or more", () => {
    const readers = new Map<string, Set<string>>(sharedRuleNames().map((name) => [name, new Set()]));
    for (const file of files)
      for (const { from, names } of importsOf(file))
        if (/^(\.\.\/)+rules$|^\.\/rules$/.test(from) && join(file, "..", from) === join(TABLES, "rules"))
          for (const name of names) {
            const stage = stageOf(file);
            if (stage !== undefined) readers.set(name, (readers.get(name) ?? new Set()).add(stage));
          }
    const lonely = [...readers]
      .filter(([, stages]) => stages.size < 2)
      .map(([name, stages]) => `${name}: ${[...stages].join()}`);
    expect(lonely).toEqual([]);
  });

  it("a stage's own rules are read by that stage alone", () => {
    const strays: string[] = [];
    for (const file of files)
      for (const { from } of importsOf(file)) {
        const target = relative(TABLES, join(file, "..", from)).split(/[\\/]/);
        if (target.length === 2 && target[1] === "rules" && STAGES.includes(target[0] as (typeof STAGES)[number]))
          if (target[0] !== stageOf(file))
            strays.push(`${relative(TABLES, file).replace(/\\/g, "/")} reads ${target.join("/")}`);
      }
    expect(strays).toEqual([]);
  });
});
