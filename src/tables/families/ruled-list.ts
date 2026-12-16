/** FAMILY « RULED LIST »: a one-column grid whose every row is its own closed box, one or two lines each: a list the
 *  author set in a table (Word draws each cell's border). The general one-text-column rule publishes it flat (26/10/2026,
 *  aimed at framed boxes, callouts, code boxes, chart gridlines); the owner, 16/12/2026: « why not keep a table if they
 *  made a table? ».
 *  Starting values to calibrate, from a read-only diagnosis of every one-column region of the fixtures (16/12/2026):
 *   - the real case, 07-gba p16-p18 (39, 42, 27 rows) and 16-exactitude p20 (5 rows): every row a closed box, every
 *     boundary ruled, at most 2 lines a row;
 *   - chart gridlines, 06 p38, 16 p6, 55 p18-p19: every boundary ruled, NO row closed;
 *   - framed text sections, 48-Programme p5, p10, p12, p14: median 8 lines a row; 10-lpc p31-p32: up to 29.
 *  Decides: the condition and the decision of this family. NOT here: the measuring (`../detect/row-ruling.ts`), where
 *  families apply (`./index.ts`).
 *  Called by: `./index.ts`. */
import type { CaseFamily } from "./index";

/** Two framed rows are a pair of boxes, not a list. */
const MIN_ROWS = 3;
/** Past two lines a row, the box frames a passage of text (48-Programme: 8). */
const MAX_LINES_PER_ROW = 2;

export const RULED_LIST: CaseFamily = {
  name: "ruled list",
  applies: (facts) =>
    facts.contentColumns === 1 &&
    facts.rows >= MIN_ROWS &&
    facts.ruledBoundaries === facts.rows + 1 &&
    facts.closedRows === facts.rows &&
    facts.rowsWithText === facts.rows &&
    facts.mostLinesInARow <= MAX_LINES_PER_ROW,
  decision: "table",
  specimens: [
    {
      file: "docx-heading-reel/07-gba-plus-analysis-report-virtual-assistant-Word.pdf",
      page: 16,
      firstColumn: [
        "AIA on Open Gov Portal.url",
        "PC Breakout Groups.xlsx.url",
        "July PC Testing Group.xlsx.url",
        "Agent List.url",
        "Employee Insights Report Summary.url",
        "Employee Research Insights - User Research Round 2.url",
        "BRD for B-L v0.3.docx",
        "Documents found in CIC tool (002).docx",
        "PSPC Roadmap and Environments Plan V1.0 (1).docx",
        "User Stories from PSPC for July Buchman Lajoie - Bilingual Bonus.docx",
        "chatbot_user_stories_July_2024 (003) Feedback.docx",
        "User Stories from PSPC for July AI.docx",
        "August Onwards User Stories.docx",
        "High Level User Stories for August 2024 Onwards.xlsx",
        "PSDI Feedback on Demo.docx",
        "CAs on Testing- Error report.xlsx",
        "July PC Testing Group.xlsx",
        "SoPs July Testing.xlsx",
        "Welcome Package Extended Blue Team - Trousse de bienvenue équipe bleue élargie v1.0.docx",
        "Blue Team Testing - FAQ.docx",
        "Blue Team Testing - FAQ.doc",
        "Bienvenue - FR .docx",
        "HCM-Template_Word_EN.dotx",
        "General Etiquette Reminders - Rappels d'étiquette générale (002).pdf",
        "High Level Plan.docx",
        "Acting Processing Needs.docx",
        "Phoenix Salaries.xlsx",
        "Pay Period Calendar - Static dates (2015 - 2040).xlsx",
        "CBA RateTables (1).xlsx",
        "SyntheticData.xlsx",
        "Collective Bargaining Agreements [TBS].xlsx",
        "Client Info Centre OverviewEN.docx",
        "Case Management System (CMT) - Training Guide (English).pdf",
        "Acting Job Aid V 2.6 December 28, 2023.pdf",
        "Acting Flow Chart.png",
        "French version case notes from CIC.docx",
        "Lexicon for French version.docx",
        "CMT Acting Cases - Image Types.xlsx",
        "Pay Update Report - Backlog Volume July 2024.xlsx",
      ],
      columns: 1,
      date: "2026-12-16",
      why: "the owner: « why not keep a table if they made a table? »",
    },
    {
      // Written limit (16/12/2026): its p19 (questions 85-102) stays flat, the one-column rule's: its facts are 18 rows,
      // 4 read as closed boxes, 3 lines in row 89. Its p16 (23-44) is read in TWO columns where Word paints a white
      // background per cell (rows 23-30, 39-44: the number apart) and one where it paints none (31-38: number and
      // question in one cell); the white fills' edges are counted as lines (`../detect/page-walk.ts`, decided 05/12).
      // No line is drawn between the number and the question on any of these pages.
      file: "docx-heading-reel/16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf",
      page: 20,
      firstColumn: [
        "103. Qu’entend-on par « jour de paye officiel » dans l’administration publique centrale et que se passe-t-il en cas de jours fériés?",
        "104. Quelles mesures liées aux augmentations d’échelon peuvent être prises lorsque le rendement d’un employé est jugé insatisfaisant?",
        "105. Quelle est l’incidence d’un congé non payé sur les crédits de congés annuels et les augmentations d’échelon?",
        "106. Quelles lignes directrices permettent de calculer la rémunération des employés saisonniers pendant la « basse saison »?",
        "107. Que prévoit la directive au sujet des exceptions relatives au dépôt direct pour les employés non visés par le processus de dépôt direct obligatoire?",
      ],
      columns: 1,
      date: "2026-12-16",
      why: "the same layout as 07-gba p16, two lines a row",
    },
  ],
};
