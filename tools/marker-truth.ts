/**
 * marker-truth — the marks a PDF declares, as a TEACHER for rules that must do without them.
 *
 * The owner's decision of 09/12/2026: nothing the PDF declares reaches what we publish (the guard is
 * `src/extractor/declared-markers-door.test.ts`), but the marks may teach. This tool runs one of our rules twice on the
 * same page: once fed with what the document declares (the teacher), once fed with our own geometric reading (the
 * student), and counts where they part. A development tool: never imported by `src/`, never in the published package.
 *
 * Lesson `figures`: the VECTOR FIGURES (`src/figures/vector-figures.ts`). The teacher takes a chart's words from Word's
 * `/Artifact` marks, the student from `src/figures/figure-labels.ts` (the product's rule; its versions and measures are
 * written there). Counted per page: figures found by each, and the runs they take, by both or by one only.
 *
 *   npx tsx tools/marker-truth.ts figures <list of PDF paths, one per line>
 */
import { readFileSync } from "node:fs";

import { createExtractionCost } from "../src/extractor/extraction-cost";
import { openPdfSource, readPageSignals } from "../src/extractor/pdf-open";
import type { PdfTextRun } from "../src/extractor/pdf-source";
import { tableBoxesOf } from "../src/figures/pdf-vector-figures";
import { figureLabels } from "../src/figures/figure-labels";
import { findVectorFigures, type FigureRun } from "../src/figures/vector-figures";

const figureRun = (run: PdfTextRun, isLabel: boolean): FigureRun & { source: PdfTextRun } => ({
  text: run.text,
  x: run.x,
  y: run.y,
  width: run.width,
  fontSize: run.fontSize,
  isLabel,
  isRotated: run.isRotated,
  isBold: run.weight === "bold",
  source: run,
});

interface PageScore {
  page: number;
  teacher: number;
  student: number;
  /** Runs taken by a figure in both readings, by the teacher only, by the student only. */
  both: number;
  teacherOnly: number;
  studentOnly: number;
}

async function scoreFile(file: string): Promise<{ tagged: boolean; pages: PageScore[] }> {
  const bytes = new Uint8Array(readFileSync(file));
  const cost = createExtractionCost();
  const { source } = await openPdfSource(bytes, cost);
  const signals = await readPageSignals(bytes, source, cost);
  const tagged = source.pages.some((page) => page.runs.some((run) => run.isArtifact));
  const pages: PageScore[] = [];
  source.pages.forEach((page, index) => {
    const marks = signals.visibleByPage.get(index) ?? [];
    if (marks.length === 0) return;
    const taken = (isLabel: (run: PdfTextRun) => boolean): { count: number; runs: Set<PdfTextRun> } => {
      const figures = findVectorFigures(
        page.runs.map((run) => figureRun(run, isLabel(run))),
        marks,
        page,
      );
      return {
        count: figures.length,
        runs: new Set(figures.flatMap((figure) => figure.runs.map((run) => run.source))),
      };
    };
    const teacher = taken((run) => run.isArtifact);
    const labels = figureLabels(
      page.runs,
      marks,
      tableBoxesOf(signals.grids.find((grid) => grid.pageIndex === index)),
      page,
    );
    const student = taken((run) => labels.has(run));
    if (teacher.count === 0 && student.count === 0) return;
    const both = [...teacher.runs].filter((run) => student.runs.has(run)).length;
    pages.push({
      page: index + 1,
      teacher: teacher.count,
      student: student.count,
      both,
      teacherOnly: teacher.runs.size - both,
      studentOnly: student.runs.size - both,
    });
  });
  return { tagged, pages };
}

const [lesson, listFile] = process.argv.slice(2);
if (lesson !== "figures" || listFile === undefined) throw new Error("usage: marker-truth.ts figures <list>");
const files = readFileSync(listFile, "utf8").split(/\r?\n/u).filter(Boolean);
const totals = { tagged: 0, both: 0, teacherOnly: 0, studentOnly: 0, untaggedStudentPages: 0 };
for (const [n, file] of files.entries()) {
  let scored: Awaited<ReturnType<typeof scoreFile>>;
  try {
    scored = await scoreFile(file);
  } catch {
    continue;
  }
  if (scored.tagged) totals.tagged += 1;
  for (const page of scored.pages) {
    if (scored.tagged) {
      totals.both += page.both;
      totals.teacherOnly += page.teacherOnly;
      totals.studentOnly += page.studentOnly;
    } else totals.untaggedStudentPages += 1;
    console.log(
      `${file.split("/").pop()}|p${page.page}|${scored.tagged ? "tagged" : "untagged"}|figures teacher ` +
        `${page.teacher} student ${page.student}|runs both ${page.both} teacher-only ${page.teacherOnly} ` +
        `student-only ${page.studentOnly}`,
    );
  }
  if ((n + 1) % 20 === 0) console.error(`progress ${n + 1}/${files.length}`);
}
console.log(
  `TOTAL: ${totals.tagged} documents with artifacts; runs taken by both ${totals.both}, teacher only ` +
    `${totals.teacherOnly}, student only ${totals.studentOnly}; untagged pages where the student finds a figure ` +
    `${totals.untaggedStudentPages}`,
);
