/** The boundary of the table module, held by its imports (owner's decision of 10/12/2026: « tout doit être propre aux
 *  tables »). Read with the TypeScript parser, as `../file-size.test.ts` reads the sources:
 *   (a) a production file of the module imports only files of the module, `doc-ir`, `doc-ir/internal`, or a shared
 *       low-level function or type of the closed list below; and it imports no RULE (a SCREAMING_CASE name) from outside;
 *   (b) a production file outside the module reaches it only through its entry, `./index.ts`;
 *   (c) a test outside the module does the same, but for the named exceptions. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = join(import.meta.dirname, "..");

/** The shared low-level files a module file may import, relative to `src/`. A new entry is a decision, not a fix. */
const SHARED_LOW_LEVEL: readonly string[] = [
  "extractor/glyph-positions.ts",
  "extractor/glyph-runs.ts",
  "extractor/pdf-line-breaks.ts",
  "extractor/pdf-links.ts",
  "extractor/pdf-model.ts",
  "extractor/pdf-source.ts",
  "extractor/text-writing-direction.ts",
  "layout/baseline-lines.ts",
  "layout/cut-word.ts",
  "layout/first-word-width.ts",
  "layout/hidden-repaints.ts",
  "layout/image-frontier.ts",
  "layout/superscript.ts",
  "layout/text-size.ts",
  "lib/extent.ts",
  "lib/sorted-window.ts",
];
const PACKAGES: readonly string[] = ["doc-ir", "doc-ir/internal"];

/** Tests outside the module that read a module file directly, each for a stated reason. */
const TEST_EXCEPTIONS: readonly string[] = [
  // Times the cell regular expressions on hostile input, beside the page's own: it needs the cell functions themselves.
  "regex-linear-time.test.ts",
];

/** A rule: a named constant, written in SCREAMING_CASE. */
const RULE_NAME = /^[A-Z][A-Z0-9_]*$/;

const ENTRY = "tables/index.ts";

interface Import {
  /** The specifier as written. */
  specifier: string;
  /** The file it reaches, relative to `src/`, for a relative specifier; undefined for a package. */
  target: string | undefined;
  /** The names it brings in. */
  names: string[];
}

const isTest = (name: string): boolean => /\.(test|test\.support)\.ts$/.test(name);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

const fromSource = (path: string): string => relative(SOURCE_ROOT, path).replaceAll("\\", "/");

/** The file a relative specifier reaches: the specifier plus « .ts », or its folder's index, or the specifier itself. */
function targetOf(file: string, specifier: string): string {
  const base = resolve(dirname(file), specifier);
  const found = [`${base}.ts`, join(base, "index.ts"), base].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );
  return fromSource(found ?? base);
}

/** The imports and re-exports of a source, `\r\n` folded at the read. */
function importsOf(path: string): Import[] {
  const source = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const found: Import[] = [];
  const add = (literal: ts.Expression | undefined, names: string[]): void => {
    if (literal === undefined || !ts.isStringLiteral(literal)) return;
    const specifier = literal.text;
    found.push({ specifier, target: specifier.startsWith(".") ? targetOf(path, specifier) : undefined, names });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const names: string[] = [];
      if (clause?.name !== undefined) names.push(clause.name.text);
      const bindings = clause?.namedBindings;
      if (bindings !== undefined && ts.isNamedImports(bindings))
        for (const element of bindings.elements) names.push((element.propertyName ?? element.name).text);
      add(node.moduleSpecifier, names);
    } else if (ts.isExportDeclaration(node)) {
      const names =
        node.exportClause !== undefined && ts.isNamedExports(node.exportClause)
          ? node.exportClause.elements.map((element) => (element.propertyName ?? element.name).text)
          : ["*"];
      add(node.moduleSpecifier, names);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node.arguments[0], ["*"]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const inModule = (fileFromSource: string): boolean => fileFromSource.startsWith("tables/");

/** What breaks the boundary in the given files: one line per offending import. */
function boundaryViolations(files: readonly string[]): string[] {
  const violations: string[] = [];
  for (const path of files) {
    const file = fromSource(path);
    const test = isTest(path);
    for (const { specifier, target, names } of importsOf(path)) {
      if (inModule(file)) {
        if (test) continue;
        if (target === undefined) {
          if (!PACKAGES.includes(specifier)) violations.push(`${file}: package « ${specifier} » is not allowed`);
          continue;
        }
        if (inModule(target)) continue;
        if (!SHARED_LOW_LEVEL.includes(target)) {
          violations.push(`${file}: imports ${target}, outside the module and the closed list`);
          continue;
        }
        for (const name of names.filter((imported) => RULE_NAME.test(imported)))
          violations.push(`${file}: imports the rule ${name} from ${target}; a table rule lives in tables/rules.ts`);
        continue;
      }
      if (target === undefined || !inModule(target) || target === ENTRY) continue;
      if (test && TEST_EXCEPTIONS.includes(file)) continue;
      violations.push(`${file}: reaches ${target} past the entry ${ENTRY}`);
    }
  }
  return violations;
}

describe("the boundary of the table module", () => {
  it("no production or test file breaks it", () => {
    expect(boundaryViolations(sourceFiles(SOURCE_ROOT))).toEqual([]);
  });

  it("every file of the closed list exists, so a moved file cannot leave a stale door open", () => {
    const all = new Set(sourceFiles(SOURCE_ROOT).map(fromSource));
    expect(SHARED_LOW_LEVEL.filter((file) => !all.has(file))).toEqual([]);
    expect(TEST_EXCEPTIONS.filter((file) => !all.has(file))).toEqual([]);
  });
});
