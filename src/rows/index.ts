/** The rows module, its ONE entry (11/12/2026): the page's declared row zones (a form, a price list, a table of
 *  contents laid out in rows with no ruled grid), how a row is read (`./pdf-row-forms.ts`, `./pdf-formed-rows.ts`), where
 *  it is placed and how row tables of one zone are merged (`./pdf-row-zones.ts`), and the contents rows
 *  (`./pdf-contents-rows.ts`). Its thresholds live in `./pdf-row-rules.ts`. It reads the column, table, reading and image
 *  modules through their entries only. Held by `../module-boundaries.test.ts`. Called by: `extractor/pdf.ts`,
 *  `page-plan/`. */
export { buildContentsRows } from "./pdf-contents-rows";
export { documentZones, groupIntoRows, mergeRowTables, rowPlaceOf } from "./pdf-row-zones";
