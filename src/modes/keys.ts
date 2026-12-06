// Tastenkürzel beim Abfragen, ohne Oberfläche testbar.
import type { Question } from './quiz';

/** Welche Antwort eine Taste wählt, null = keine. */
export function shortcutChoice(question: Question, key: string): number | null {
  if (question.kind === 'choice') {
    const index = /^[1-9]$/.test(key) ? Number(key) - 1 : 'abcdefghi'.indexOf(key);
    return index >= 0 && index < question.options.length ? index : null;
  }
  if (question.kind === 'tf') {
    if (key === '1' || key === 'r' || key === 'arrowleft') return 0;
    if (key === '2' || key === 'f' || key === 'arrowright') return 1;
  }
  return null;
}
