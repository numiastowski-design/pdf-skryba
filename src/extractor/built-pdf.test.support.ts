/** Test helper: a PDF a test used to build with a PDF writer, frozen once as a real file (14/12/2026, the writer left the
 *  dependencies): `fixtures/pdf-built/<test>/<name>.pdf`, a `made` row of `fixtures/PUBLIC.tsv` each.
 *  NOT here: how it was built (the file is the fact). Called by: the tests that used to build their PDF. */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

/** The bytes of the PDF `name` of the test `test`. */
export function builtPdf(test: string, name: string, root: string = ROOT): Uint8Array {
  const path = `fixtures/pdf-built/${test}/${name}.pdf`;
  if (!existsSync(join(root, path))) throw new Error(`built PDF missing: ${path}`);
  return new Uint8Array(readFileSync(join(root, path)));
}
