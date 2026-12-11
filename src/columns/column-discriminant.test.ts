/** The three stages of the column discriminant (`./column-discriminant.ts`), on synthetic coordinates. Moved from
 *  `layout/geometry.test.ts` on 11/12/2026: the columns' rules are tested here, by their own module. */
import { describe, expect, it } from "vitest";

import {
  detectColumnGutter,
  hasRepeatedSecondRhythm,
  looksLikeTextColumns,
  measureVerticalRhythm,
} from "./column-discriminant";
import type { Fragment } from "doc-ir/internal";

/** A page in two bands: left column at x=60 (width `leftWidth`), right column at x=320. The vertical gaps are
 *  given one by one, to build a single or a double rhythm. */
const twoBandPage = (opts: {
  gaps: number[];
  leftText: string;
  rightText: string;
  leftWidth?: number;
}): Fragment[][] => {
  const lines: Fragment[][] = [];
  let y = 700;
  for (let i = 0; i <= opts.gaps.length; i++) {
    lines.push([
      { text: opts.leftText, x: 60, y, width: opts.leftWidth ?? 220, height: 9 },
      { text: opts.rightText, x: 320, y, width: 220, height: 9 },
    ]);
    y -= opts.gaps[i] ?? 0;
  }
  return lines;
};

const uniform = (count: number, gap: number): number[] => Array.from({ length: count }, () => gap);

describe("detectColumnGutter (point 13, étage 1 — la page est-elle en bandes ?)", () => {
  it("trouve la coupe entre deux bandes séparées par du vide", () => {
    const gutter = detectColumnGutter(
      twoBandPage({ gaps: uniform(11, 12), leftText: "prose de gauche", rightText: "prose de droite" }),
    );
    // The bands run 60 to 280 and 320 to 540: the gutter is [280, 320]. The profile works in one-point bins and
    // rounds the edges outwards, hence the point of play.
    expect(gutter!.start).toBeGreaterThanOrEqual(279);
    expect(gutter!.start).toBeLessThanOrEqual(282);
    expect(gutter!.end).toBeGreaterThanOrEqual(318);
    expect(gutter!.end).toBeLessThanOrEqual(321);
    expect(Math.abs(gutter!.cut - 300)).toBeLessThanOrEqual(2);
  });

  it("ne voit aucune gouttière sur une page d'une seule bande", () => {
    const lines = Array.from({ length: 12 }, (_, i) => [
      { text: "une ligne de prose ordinaire", x: 60, y: 700 - i * 12, width: 460, height: 9 },
    ]);
    expect(detectColumnGutter(lines)).toBeUndefined();
  });

  it("survit à quelques lignes pleine largeur — un titre n'efface pas la gouttière", () => {
    // Why the profile is a fraction of the lines: as presence or absence, one full-width line would erase it all.
    const lines = twoBandPage({ gaps: uniform(19, 12), leftText: "prose de gauche", rightText: "prose de droite" });
    lines.unshift([{ text: "un titre qui traverse toute la page", x: 60, y: 720, width: 480, height: 14 }]);
    expect(Math.abs(detectColumnGutter(lines)!.cut - 300)).toBeLessThanOrEqual(2);
  });

  it("ne prend pas une marge pour une gouttière", () => {
    // The white right of the text touches the edge of the box: a margin.
    const lines = Array.from({ length: 12 }, (_, i) => [
      { text: "texte", x: 60, y: 700 - i * 12, width: 100, height: 9 },
    ]);
    expect(detectColumnGutter(lines)).toBeUndefined();
  });
});

describe("verticalRhythm / hasRepeatedSecondRhythm (point 13, étage 2 — la preuve positive de tableau)", () => {
  it("de la prose a UN rythme : le second écart n'est pas répété", () => {
    const lines = twoBandPage({ gaps: uniform(20, 12), leftText: "prose de gauche", rightText: "prose de droite" });
    const rhythm = measureVerticalRhythm(lines);
    expect(rhythm?.mode).toBe(12);
    expect(rhythm?.secondCount).toBe(0);
    expect(hasRepeatedSecondRhythm(lines)).toBe(false);
  });

  it("un tableau en a DEUX : l'interligne dans la cellule, la séparation entre rangées", () => {
    // Four rows of three lines, 20 pt apart.
    const gaps = [12, 12, 20, 12, 12, 20, 12, 12, 20, 12, 12];
    const lines = twoBandPage({ gaps, leftText: "cellule de gauche", rightText: "cellule de droite" });
    const rhythm = measureVerticalRhythm(lines);
    expect(rhythm?.mode).toBe(12);
    expect(rhythm?.second).toBe(20);
    expect(rhythm?.secondCount).toBe(3);
    expect(hasRepeatedSecondRhythm(lines)).toBe(true);
  });

  it("un second écart vu deux fois seulement reste du bruit", () => {
    const lines = twoBandPage({
      gaps: [12, 12, 12, 20, 12, 12, 20, 12, 12, 12],
      leftText: "gauche",
      rightText: "droite",
    });
    expect(measureVerticalRhythm(lines)?.secondCount).toBe(2);
    expect(hasRepeatedSecondRhythm(lines)).toBe(false);
  });
});

describe("looksLikeTextColumns (point 13, étage 3 — la preuve positive de colonnes)", () => {
  const PROSE = "une ligne de prose qui remplit sa colonne";

  it("reconnaît deux bandes denses de prose", () => {
    expect(looksLikeTextColumns(twoBandPage({ gaps: uniform(20, 12), leftText: PROSE, rightText: PROSE }), 300)).toBe(
      true,
    );
  });

  it("refuse une page trop courte, même parfaitement en bandes", () => {
    // A case with no remedy: at this density, two columns of prose and a label/value block differ only by the
    // length of their fragments.
    expect(looksLikeTextColumns(twoBandPage({ gaps: uniform(5, 12), leftText: PROSE, rightText: PROSE }), 300)).toBe(
      false,
    );
  });

  it("refuse un bloc libellé / valeur, dont les fragments sont trop courts", () => {
    expect(
      looksLikeTextColumns(
        twoBandPage({ gaps: uniform(20, 16), leftText: "Date d'emission", rightText: "12 mars 2026" }),
        300,
      ),
    ).toBe(false);
  });

  it("refuse une page dont une seule bande porte de la prose", () => {
    const lines = Array.from({ length: 20 }, (_, i) => [
      { text: PROSE, x: 60, y: 700 - i * 12, width: 220, height: 9 },
    ]);
    expect(looksLikeTextColumns(lines, 300)).toBe(false);
  });

  /** The share of lines that start with a lowercase letter only refuses partitions, it allows none more. */
  describe("part de minuscules initiales", () => {
    it("refuse un formulaire long dont les libellés sont assez bavards pour passer le compte de mots", () => {
      // Each label has four words or more, so `MIN_WORDS_PER_FRAGMENT` is met, but no line starts in lowercase:
      // nothing is wrapped.
      const lines = twoBandPage({
        gaps: uniform(20, 16),
        leftText: "Date de derniere mise a jour",
        rightText: "Douze mars deux mille vingt six",
      });
      expect(looksLikeTextColumns(lines, 300)).toBe(false);
    });

    it("accepte le même formulaire si ses bandes sont de la prose repliée", () => {
      // Same geometry, same fragment length: only the initial case changes.
      const lines = twoBandPage({
        gaps: uniform(20, 16),
        leftText: "date de derniere mise a jour",
        rightText: "douze mars deux mille vingt six",
      });
      expect(looksLikeTextColumns(lines, 300)).toBe(true);
    });

    /**
     * The guard by the share of cased characters. In a script with no case the share of initial lowercase is zero,
     * which is silence, not information: without the guard the signal would refuse every Japanese, Chinese or
     * Korean document.
     *
     * The first case below gives the band fragments separated by spaces, artificial for Japanese: otherwise the
     * refusal would also come from `MIN_WORDS_PER_FRAGMENT`, since `wordCount` splits on spaces.
     */
    it("ne consulte pas le signal sur une écriture sans casse", () => {
      const lines = twoBandPage({
        gaps: uniform(20, 12),
        leftText: "デジタル 技術 の 活用 は 進んで いる",
        rightText: "情報 通信 白書 の 記述 に よれば",
      });
      // No lowercase anywhere, and accepted all the same.
      expect(looksLikeTextColumns(lines, 300)).toBe(true);
    });

    it("consulte le signal dès que le texte est majoritairement à casse", () => {
      const lines = twoBandPage({
        gaps: uniform(20, 12),
        leftText: "Une Ligne De Prose Qui Remplit",
        rightText: "Une Autre Ligne De Prose Ici",
      });
      expect(looksLikeTextColumns(lines, 300)).toBe(false);
    });
  });
});
