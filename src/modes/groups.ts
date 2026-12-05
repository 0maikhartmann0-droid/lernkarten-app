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
export function splitIntoGroups(cards: readonly Card[]): Group[] {
  const chapters = new Map<string | undefined, Card[]>();
  for (const card of [...cards].sort((a, b) => a.order - b.order)) {
    const list = chapters.get(card.chapter);
    if (list) list.push(card);
    else chapters.set(card.chapter, [card]);
  }

  const groups: Group[] = [];
  for (const [chapter, list] of chapters) {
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

export type Stage = 'auswahl' | 'tippen';

export interface Round {
  stage: Stage;
  items: Item[];
  /** Alle Karten, die noch durch beide Runden müssen */
  cycle: Item[];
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
  const choosing = cycle.filter((i) => i.choose);
  if (choosing.length > 0) return { stage: 'auswahl', items: choosing, cycle };
  return typingRound(cycle);
}

/**
 * Was auf eine Runde folgt. Falsches aus der Auswahl kommt gleich noch einmal. Falsches aus der
 * Tipprunde beginnt wieder bei der Auswahl.
 */
export function nextRound(round: Round, wrongKeys: ReadonlySet<string>): Round | null {
  const wrong = round.items.filter((i) => wrongKeys.has(i.card.key));
  if (round.stage === 'tippen') return wrong.length > 0 ? startRounds(wrong) : null;
  if (wrong.length > 0) return { stage: 'auswahl', items: wrong, cycle: round.cycle };
  return typingRound(round.cycle);
}

function typingRound(cycle: Item[]): Round | null {
  const items = cycle.filter((i) => i.type);
  return items.length > 0 ? { stage: 'tippen', items, cycle } : null;
}

/** Die Fragen einer Runde in neuer Reihenfolge, Antwortmöglichkeiten neu gemischt. */
export function roundQuestions(round: Round, random: () => number): Question[] {
  return shuffle(round.items, random).map((item) =>
    round.stage === 'auswahl' ? reshuffle(item.choose!, random) : item.type!,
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
