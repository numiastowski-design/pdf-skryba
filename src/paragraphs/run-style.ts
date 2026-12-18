/** The style of one piece of text: the marks it is published with, whether two pieces share it, a piece copied with it.
 *  NOT here: how pieces are gathered into a paragraph (`./pdf-paragraphs.ts`), nor what is bold, raised or lowered
 *  (`lines/pdf-lines.ts`). Moved out of `./pdf-paragraphs.ts` on 18/12/2026.
 *  Called by: `./pdf-paragraphs.ts`. */
import type { InlineMark } from "doc-ir";
import type { TextRun } from "../model";

/** The inline marks a run carries: strong, em, sup. */
export const marksOf = (run: TextRun): InlineMark[] => [
  ...(run.isBold ? ["strong" as const] : []),
  ...(run.isItalic === true ? ["em" as const] : []),
  ...(run.isSuperscript === true ? ["sup" as const] : []),
  ...(run.isSubscript === true ? ["sub" as const] : []),
];

/** Two text runs of one style (emphasis, link, raised call) merge into one piece. */
export const isSameStyle = (first: TextRun, second: TextRun): boolean =>
  first.isBold === second.isBold &&
  (first.isItalic === true) === (second.isItalic === true) &&
  first.href === second.href &&
  first.isSuperscript === second.isSuperscript &&
  first.isSubscript === second.isSubscript;

/** A piece copied into the paragraph being gathered, with its marks and nothing undefined. */
export const copyOfRun = (run: TextRun): TextRun => ({
  text: run.text,
  isBold: run.isBold,
  ...(run.isItalic === true ? { isItalic: true } : {}),
  ...(run.marker !== undefined ? { marker: run.marker } : {}),
  ...(run.href !== undefined ? { href: run.href } : {}),
  ...(run.isSuperscript === true ? { isSuperscript: true } : {}),
  ...(run.isSubscript === true ? { isSubscript: true } : {}),
});
