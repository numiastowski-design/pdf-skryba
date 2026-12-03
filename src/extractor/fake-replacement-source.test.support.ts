/**
 * A fixed reading of some pages, done « elsewhere », for the tests of the document composed with those pages replaced
 * (`composePdfReading`): a test sets the per-page texts for given document bytes, anything else answers an empty list,
 * and every call is kept. Decides nothing about a reading; never a network call, never randomness.
 * Called by: the tests that compose a document with replaced pages (`./replaced-pages.test.support.ts`).
 */

import type { BinaryRef } from "doc-ir/internal";

/** The text of one page, as the other reading gives it. */
export interface ReplacementText {
  text: string;
}

/** The other reading: one text per page of the PDF it is given, in page order. */
export interface ReplacementSource {
  readPages(pdf: BinaryRef, opts?: { languages?: string[] }): Promise<ReplacementText[]>;
}

const keyOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");

export class FakeReplacementSource implements ReplacementSource {
  private readonly documentResults = new Map<string, ReplacementText[]>();
  private readonly documentCalls: BinaryRef[] = [];

  /** Sets the per-page results returned the next time `readPages` is called with these exact bytes. */
  setDocumentResult(bytes: Uint8Array, results: ReplacementText[]): void {
    this.documentResults.set(keyOf(bytes), results);
  }

  get documentCallCount(): number {
    return this.documentCalls.length;
  }

  get documentCalledWith(): readonly BinaryRef[] {
    return this.documentCalls;
  }

  async readPages(doc: BinaryRef): Promise<ReplacementText[]> {
    this.documentCalls.push(doc);
    return this.documentResults.get(keyOf(doc.bytes)) ?? [];
  }
}
