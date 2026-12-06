// Lernen in Gruppen: Ein Deck wird in Gruppen von etwa zehn Karten geteilt. Jede Gruppe läuft erst
// als Auswahlrunde (Multiple Choice), dann als Tipprunde. Reine Funktionen ohne Oberfläche.
import type { Card } from '../db/types';
import type { SrsState } from '../srs/sm2';
import { isTypeable } from './distractors';
import { buildQuestion, clozeQuestion, reshuffle, shuffle, type Question } from './quiz';

export const GROUP_SIZE = 10;
const MAX_GROUP_SIZE = 12;

export interface Group {
  /** Fortlaufend über das ganze Deck, ab 1 */
  number: number;
  chapter?: string;
  cards: Card[];
}

/**
 * Teilt Karten in Gruppen von etwa GROUP_SIZE. Kapitel werden nicht gemischt, und statt eines
 * winzigen Rests werden die Gruppen gleichmäßig groß, höchstens MAX_GROUP_SIZE (14 Karten: 7 + 7).
 */
export function splitIntoGroups(
  cards: readonly Card[],
  chapterOrder: readonly string[] = [],
): Group[] {
  const chapters = new Map<string | undefined, Card[]>();
  for (const card of [...cards].sort((a, b) => a.order - b.order)) {
    const list = chapters.get(card.chapter);
    if (list) list.push(card);
    else chapters.set(card.chapter, [card]);
  }

  // Kapitel in der gewünschten Reihenfolge (deck.chapters), sonst in der Reihenfolge der Karten
  const rank = (name: string | undefined) => {
    const i = chapterOrder.indexOf(name?.trim() ?? '');
    return i === -1 ? chapterOrder.length : i;
  };
  const ordered = [...chapters].sort(([a], [b]) => rank(a) - rank(b));
  const groups: Group[] = [];
  for (const [chapter, list] of ordered) {
    const count = Math.max(
      Math.round(list.length / GROUP_SIZE),
      Math.ceil(list.length / MAX_GROUP_SIZE),
    );
    let start = 0;
    for (let i = 0; i < count; i++) {
      const end = start + Math.ceil((list.length - start) / (count - i));
      const group: Group = { number: groups.length + 1, cards: list.slice(start, end) };
      if (chapter !== undefined) group.chapter = chapter;
      groups.push(group);
      start = end;
    }
  }
  return groups;
}

export type GroupStatus = 'Neu' | 'Noch üben' | 'Gelernt';

/** Gelernt heißt: Jede Karte der Gruppe wurde zuletzt richtig beantwortet. */
export function groupStatus(
  group: Group,
  states: ReadonlyMap<string, SrsState>,
  today: number,
): { status: GroupStatus; due: number } {
  const own = group.cards.map((c) => states.get(c.key));
  const due = own.filter((s) => s !== undefined && s.due <= today).length;
  if (own.every((s) => s === undefined)) return { status: 'Neu', due };
  const learned = own.every((s) => s !== undefined && s.reps > 0);
  return { status: learned ? 'Gelernt' : 'Noch üben', due };
}

export interface Item {
  card: Card;
  /** Frage der Auswahlrunde, null = Karte hat keine */
  choose: Question | null;
  /** Frage der Tipprunde, null = Karte ist schon mit der Auswahl abgeschlossen */
  type: Question | null;
}

/** auswahl: erste Runde · tippen: Eintippen · hilfe: Auswahl nach zweimal falsch Tippen */
export type Stage = 'auswahl' | 'tippen' | 'hilfe';

/** Nach so vielen Tippfehlern in Folge kommt die Karte einmal als Auswahl (Hilfe). */
export const MISSES_BEFORE_HELP = 2;

export interface Round {
  stage: Stage;
  items: Item[];
  /** Karten, die nach dieser Runde (noch) getippt werden */
  cycle: Item[];
  /** Falsch Getipptes in Folge je Karte */
  misses: ReadonlyMap<string, number>;
  /** Wiederholung: von Anfang an nur abrufen, keine Auswahlrunde vorweg */
  review?: boolean;
}

/** Kurzer Name der Runde für die Anzeige oben: Auswahl, Tippen, Wiederholung, Hilfe. */
export function roundLabel(round: Round): string {
  if (round.stage === 'hilfe') return 'Hilfe';
  if (round.stage === 'auswahl') return 'Auswahl';
  return round.review ? 'Wiederholung' : 'Tippen';
}

export function planItem(card: Card, deckCards: readonly Card[], random: () => number): Item {
  const mode = card.type === 'tf' ? 'tf' : 'mc';
  const choose = card.type === 'cloze' ? null : buildQuestion(card, mode, deckCards, random);
  return { card, choose, type: typingQuestion(card) };
}

function typingQuestion(card: Card): Question | null {
  switch (card.type) {
    case 'tf':
      return null;
    case 'cloze':
      return clozeQuestion(card);
    case 'mc': {
      const answer = typeof card.answer === 'number' ? card.choices?.[card.answer] : undefined;
      // "Welche der folgenden Aussagen …" lässt sich ohne die Auswahl nicht beantworten.
      if (!answer || !isTypeable(answer) || /folgende|welche aussage/i.test(card.front))
        return null;
      return { kind: 'typed', card, prompt: card.front, answer };
    }
    case 'basic':
    case 'typed': {
      const answer = card.back ?? '';
      const typed = card.type === 'typed' ? !/[$\\\n]/.test(answer) : isTypeable(answer);
      return typed
        ? { kind: 'typed', card, prompt: card.front, answer }
        : { kind: 'self', card, front: card.front, back: answer };
    }
  }
}

/** Erste Runde für die Karten, null, wenn nichts abzufragen ist. */
export function startRounds(cycle: Item[]): Round | null {
  const misses = new Map<string, number>();
  const choosing = cycle.filter((i) => i.choose);
  if (choosing.length > 0) return { stage: 'auswahl', items: choosing, cycle, misses };
  return typingRound(cycle, misses);
}

/**
 * Wiederholung: Karten werden gleich abgerufen (eingetippt bzw. selbst bewertet). Karten ohne
 * Tippfrage (Richtig/Falsch, Multiple Choice mit langer Antwort) kommen mit ihrer Auswahl dran.
 */
export function startRetrieval(cycle: Item[]): Round | null {
  const items = cycle.flatMap((i): Item[] => {
    if (i.type) return [i];
    return i.choose ? [{ ...i, type: i.choose, choose: null }] : [];
  });
  const round = typingRound(items, new Map());
  return round && { ...round, review: true };
}

/**
 * Was auf eine Runde folgt:
 * - Falsches aus einer Auswahl (auch der Hilfe) kommt gleich noch einmal als Auswahl.
 * - Falsch Getipptes kommt am Ende der Tipprunde noch einmal zum Tippen.
 * - Erst nach MISSES_BEFORE_HELP Fehlern in Folge kommt eine Karte einmal als Auswahl (Hilfe),
 *   danach wird sie wieder getippt; der Zähler beginnt dann von vorn.
 */
export function nextRound(round: Round, wrongKeys: ReadonlySet<string>): Round | null {
  const next = followingRound(round, wrongKeys);
  return next && round.review ? { ...next, review: true } : next;
}

function followingRound(round: Round, wrongKeys: ReadonlySet<string>): Round | null {
  const wrong = round.items.filter((i) => wrongKeys.has(i.card.key));
  if (round.stage === 'tippen') {
    if (wrong.length === 0) return null;
    const misses = new Map<string, number>();
    for (const item of wrong) misses.set(item.card.key, (round.misses.get(item.card.key) ?? 0) + 1);
    const help = wrong.filter((i) => i.choose && misses.get(i.card.key)! >= MISSES_BEFORE_HELP);
    if (help.length > 0) return { stage: 'hilfe', items: help, cycle: wrong, misses };
    return typingRound(wrong, misses);
  }
  if (wrong.length > 0) return { ...round, items: wrong };
  if (round.stage === 'hilfe') {
    const misses = new Map(round.misses);
    for (const item of round.items) misses.delete(item.card.key);
    return typingRound(round.cycle, misses);
  }
  return typingRound(round.cycle, round.misses);
}

function typingRound(cycle: Item[], misses: ReadonlyMap<string, number>): Round | null {
  const items = cycle.filter((i) => i.type);
  return items.length > 0 ? { stage: 'tippen', items, cycle, misses } : null;
}

/** Die Fragen einer Runde in neuer Reihenfolge, Antwortmöglichkeiten neu gemischt. */
export function roundQuestions(round: Round, random: () => number): Question[] {
  return shuffle(round.items, random).map((item) =>
    round.stage === 'tippen' ? item.type! : reshuffle(item.choose!, random),
  );
}

/**
 * Zählt eine Antwort für die Lernplanung? Die Auswahl allein reicht nicht, wenn die Karte danach
 * noch getippt wird.
 */
export function countsForSchedule(round: Round, cardKey: string): boolean {
  if (round.stage === 'tippen') return true;
  return round.items.some((i) => i.card.key === cardKey && i.type === null);
}
