/** The marked-content stack of a page walk (ISO 32000-1 §14.6), independent of `q`/`Q`. Moved out of
 *  `./glyph-positions.ts` on 15/12/2026 (its size baseline). */

/** The open marked-content levels of a page: their `/MCID`s and which are an `/Artifact`. Both answers a glyph needs are kept
 *  up to date on push and pop, so that reading them is O(1) however deep the stack (a hostile page opens a million `BDC`
 *  without `EMC`; scanning the stack at each glyph would be quadratic). */
export class MarkedContentStack {
  /** For each level, the innermost mcid defined at that level or below (a `BMC` without mcid inherits). */
  private readonly mcids: (number | undefined)[] = [];
  private readonly artifacts: boolean[] = [];
  private artifactDepth = 0;

  push(mcid: number | undefined, artifact: boolean): void {
    this.mcids.push(mcid ?? this.innermostMcid);
    this.artifacts.push(artifact);
    if (artifact) this.artifactDepth += 1;
  }

  pop(): void {
    if (this.mcids.length === 0) return;
    this.mcids.pop();
    if (this.artifacts.pop() === true) this.artifactDepth -= 1;
  }

  get innermostMcid(): number | undefined {
    return this.mcids[this.mcids.length - 1];
  }

  get isInArtifact(): boolean {
    return this.artifactDepth > 0;
  }
}
