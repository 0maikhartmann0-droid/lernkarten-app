// Prüfungstermin je Deck: Abstände so begrenzen, dass jede Karte vor der Prüfung mehrmals kommt.
// Der Tag vor der Prüfung gehört dem Abschlusstest.
import type { SrsState } from './sm2';

/** Bis zur Prüfung soll eine Karte noch mindestens so oft wiederkommen. */
export const REPEATS_BEFORE_EXAM = 3;

/** Tagesnummer aus JJJJ-MM-TT (lokale Zeit, wie dayNumber). */
export function dayOfIso(iso: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  if (Number.isNaN(date.getTime())) return undefined;
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);
}

/** Letzter Tag für normale Wiederholungen: der Tag vor dem Abschlusstest. */
const lastReviewDay = (examDay: number) => examDay - 2;

/**
 * Begrenzt den Abstand nach einer Bewertung: höchstens ein Drittel der verbleibenden Zeit, und
 * fällig spätestens am letzten Wiederholungstag. Ohne Prüfung oder danach bleibt alles, wie es ist.
 */
export function capForExam<T extends SrsState>(state: T, today: number, examDay?: number): T {
  if (examDay === undefined || today > lastReviewDay(examDay) || state.interval === 0) return state;
  const left = lastReviewDay(examDay) - today;
  const cap = Math.max(1, Math.floor(left / REPEATS_BEFORE_EXAM));
  const interval = Math.min(state.interval, cap);
  if (interval === state.interval) return state;
  return { ...state, interval, due: today + interval };
}

/** Neue Karten pro Tag, damit bis zum letzten Wiederholungstag alle einmal gelernt sind. */
export function newPerDayForExam(
  newPerDay: number,
  fresh: number,
  today: number,
  examDay?: number,
): number {
  if (examDay === undefined || fresh === 0) return newPerDay;
  const days = Math.max(1, lastReviewDay(examDay) - today + 1);
  return Math.max(newPerDay, Math.ceil(fresh / days));
}

/** Heute oder morgen ist Prüfung: Zeit für den Abschlusstest. */
export const isFinalTestDay = (today: number, examDay?: number): boolean =>
  examDay !== undefined && (today === examDay - 1 || today === examDay);

/** „Prüfung in 12 Tagen“, „Prüfung morgen“, „Prüfung heute“ – oder nichts, wenn vorbei. */
export function examText(today: number, examDay?: number): string | undefined {
  if (examDay === undefined || examDay < today) return undefined;
  const days = examDay - today;
  if (days === 0) return 'Prüfung heute';
  if (days === 1) return 'Prüfung morgen';
  return `Prüfung in ${days} Tagen`;
}
