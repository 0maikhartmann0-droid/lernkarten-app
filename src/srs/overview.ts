// Übersicht je Deck und Kapitel: wie viel ist gelernt, was ist fällig, wo hakt es.
import type { Card, Deck } from '../db/types';
import type { SrsState } from './sm2';

type State = SrsState & { lastReview?: number };

/** Ab so vielen Tagen ohne Abfrage gilt eine Karte als Schwachstelle. */
export const STALE_DAYS = 21;

/** Gelernt: zuletzt richtig beantwortet („Nochmal“ setzt reps auf 0). */
export const isLearned = (s: State | undefined): boolean => s !== undefined && s.reps >= 1;
/** Sicher: mindestens zweimal in Folge richtig, an verschiedenen Tagen. */
export const isSafe = (s: State | undefined): boolean => s !== undefined && s.reps >= 2;

/** Schwachstelle: zuletzt falsch beantwortet oder lange nicht mehr gesehen. */
export function isWeak(s: State | undefined, now: number): boolean {
  if (s === undefined) return false;
  if (s.reps === 0) return true;
  return s.lastReview !== undefined && now - s.lastReview >= STALE_DAYS * 86_400_000;
}

/** Schwachstellen zuerst die falschen (oft vergessene vorn), dann die am längsten ungesehenen. */
export function weakCards(cards: readonly Card[], states: ReadonlyMap<string, State>, now: number) {
  return cards
    .filter((c) => isWeak(states.get(c.key), now))
    .sort((a, b) => {
      const sa = states.get(a.key)!;
      const sb = states.get(b.key)!;
      const wrong = Number(sb.reps === 0) - Number(sa.reps === 0);
      return wrong || sb.lapses - sa.lapses || (sa.lastReview ?? 0) - (sb.lastReview ?? 0);
    });
}

export const NO_CHAPTER = '';
export const chapterOf = (card: Pick<Card, 'chapter'>): string =>
  card.chapter?.trim() || NO_CHAPTER;

/**
 * Reihenfolge der Kapitel: zuerst deck.chapters (soweit Karten darin liegen), dann weitere
 * Kapitel in der Reihenfolge ihrer ersten Karte, Karten ohne Kapitel zuletzt.
 */
export function chapterOrder(deck: Pick<Deck, 'chapters'>, cards: readonly Card[]): string[] {
  const used = new Set(cards.map(chapterOf));
  const order = [...new Set(deck.chapters ?? [])].filter((c) => used.has(c) && c !== NO_CHAPTER);
  for (const card of [...cards].sort((a, b) => a.order - b.order)) {
    const name = chapterOf(card);
    if (name !== NO_CHAPTER && !order.includes(name)) order.push(name);
  }
  if (used.has(NO_CHAPTER)) order.push(NO_CHAPTER);
  return order;
}

/** Karten nach Kapitelreihenfolge, innerhalb eines Kapitels nach Dateireihenfolge. */
export function sortByChapter(deck: Pick<Deck, 'chapters'>, cards: readonly Card[]): Card[] {
  const rank = new Map(chapterOrder(deck, cards).map((name, i) => [name, i]));
  return [...cards].sort(
    (a, b) => rank.get(chapterOf(a))! - rank.get(chapterOf(b))! || a.order - b.order,
  );
}

export type ChapterStatus = 'Neu' | 'Noch üben' | 'Gelernt';

export interface ChapterInfo {
  /** Kapitelname, '' = ohne Kapitel */
  name: string;
  label: string;
  cards: Card[];
  total: number;
  learned: number;
  safe: number;
  due: number;
  weak: number;
  status: ChapterStatus;
}

export function chapterInfo(
  name: string,
  label: string,
  cards: Card[],
  states: ReadonlyMap<string, State>,
  today: number,
  now: number,
): ChapterInfo {
  const own = cards.map((c) => states.get(c.key));
  const learned = own.filter(isLearned).length;
  let status: ChapterStatus = 'Noch üben';
  if (own.every((s) => s === undefined)) status = 'Neu';
  else if (learned === cards.length) status = 'Gelernt';
  return {
    name,
    label,
    cards,
    total: cards.length,
    learned,
    safe: own.filter(isSafe).length,
    due: own.filter((s) => s !== undefined && s.due <= today).length,
    weak: own.filter((s) => isWeak(s, now)).length,
    status,
  };
}

export interface DeckOverview {
  chapters: ChapterInfo[];
  /** Hat das Deck überhaupt Kapitel? Sonst gibt es nur „Alle Karten“. */
  withChapters: boolean;
  total: number;
  safe: number;
  learned: number;
  due: number;
  fresh: number;
  weak: number;
}

export function deckOverview(
  deck: Pick<Deck, 'chapters'>,
  cards: readonly Card[],
  states: ReadonlyMap<string, State>,
  today: number,
  now: number,
): DeckOverview {
  const withChapters = cards.some((c) => chapterOf(c) !== NO_CHAPTER);
  const sorted = sortByChapter(deck, cards);
  const chapters = chapterOrder(deck, cards).map((name) =>
    chapterInfo(
      name,
      name !== NO_CHAPTER ? name : withChapters ? 'Ohne Kapitel' : 'Alle Karten',
      sorted.filter((c) => chapterOf(c) === name),
      states,
      today,
      now,
    ),
  );
  const sum = (field: 'safe' | 'learned' | 'due' | 'weak') =>
    chapters.reduce((n, c) => n + c[field], 0);
  return {
    chapters,
    withChapters,
    total: cards.length,
    safe: sum('safe'),
    learned: sum('learned'),
    due: sum('due'),
    weak: sum('weak'),
    fresh: cards.filter((c) => !states.has(c.key)).length,
  };
}

/** „62 von 97 Karten sicher · 8 heute fällig · Prüfung in 12 Tagen“ */
export function overviewLine(overview: DeckOverview, exam?: string): string {
  const parts = [`${overview.safe} von ${overview.total} Karten sicher`];
  if (overview.due > 0) parts.push(`${overview.due} heute fällig`);
  if (exam) parts.push(exam);
  return parts.join(' · ');
}
