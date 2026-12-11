/** The one sentence end (11/12/2026): whether a text ends its sentence. Read by the pitch break of the
 *  lines (`paragraphs/pdf-line-breaks.ts`) and by the join of cut paragraphs on the published page
 *  (`pipeline/cut-paragraph-repair.ts`), so that the paragraph the reader cuts and the one the repair joins agree.
 *  Before, the repair had its own end: the last character alone among `. : ; ! ? » " … )`, so « growth.¹ » went on and
 *  « (see annex) » ended.
 *  NOT here: what a sentence going on looks like on the next line (each caller's own). */

/**
 * A sentence end: a stop, a colon or semicolon, an ellipsis, then closing quotes or brackets and a note call
 * (« growth.¹ », « growth.12 », « growth.[3] »), blanks allowed among them: French sets a space, often a no-break one,
 * before its closing guillemet (« il dit « oui. » »). Tested on the text's last `SENTENCE_TAIL` characters only: a hostile
 * text may be any length.
 * A closing quote or guillemet alone ends too (« cliquez sur « J'ai déjà un compte » », 31-Guide-Demarche-AAP p1: the
 * next line is another step). Not a closing bracket alone (« l'occasion de (re) » goes on, sd-3776780 p1), nor an
 * apostrophe (« l’ » is an elision cut at the line end).
 * Measured on 120 PDFs (11/12/2026): the reader's pages unchanged; on the 94 pages the app publishes (repairs applied,
 * 26 refused by its caps), one changes against the repair's former end, rightly (sd-3776780 p1, « (re) » joined).
 */
const SENTENCE_END = /[.!?:;…](?:["'»”’)\]\d\p{No}[]|\s)*$|[»”"]\s*$/u;
const SENTENCE_TAIL = 32;

export const endsSentence = (text: string): boolean => SENTENCE_END.test(text.slice(-SENTENCE_TAIL));
