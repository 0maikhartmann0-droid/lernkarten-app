import type { Rating, SrsState } from '../srs/sm2';

export type CardType = 'basic' | 'mc' | 'tf' | 'cloze' | 'typed';

export const CARD_TYPES: readonly CardType[] = ['basic', 'mc', 'tf', 'cloze', 'typed'];

export type StudyMode = 'karteikarten' | 'quiz';

export interface Deck {
  id: string;
  title: string;
  subject: string;
  created: string;
  source?: string;
  importedAt: number;
  updatedAt: number;
  /** In der App umbenannt – ein Re-Import überschreibt den Titel dann nicht. */
  renamed?: boolean;
  /** Kapitelnamen in Lernreihenfolge (aus der Deck-Datei) */
  chapters?: string[];
  /** Prüfungstermin JJJJ-MM-TT – nur auf dem Gerät, nicht Teil der Deck-Datei */
  examDate?: string;
}

/** Karteninhalt, wie er im Deck-JSON steht. */
export interface CardContent {
  id: string;
  type: CardType;
  front: string;
  back?: string;
  choices?: string[];
  answer?: number | boolean;
  explain?: string;
  tags: string[];
  source?: string;
  image?: string;
  /** Kapitel innerhalb des Decks – teilt das Lernen in Gruppen auf */
  chapter?: string;
  /** Selbst gewählte falsche Antworten für Multiple Choice (bei basic und typed) */
  distractors?: string[];
}

export interface Card extends CardContent {
  /** Primärschlüssel: deckId + "::" + id */
  key: string;
  deckId: string;
  order: number;
  /** In der App angelegt oder geändert – ein Re-Import würde das überschreiben. */
  editedAt?: number;
}

export interface ReviewState extends SrsState {
  cardKey: string;
  deckId: string;
  lastReview: number;
  /** Wie oft richtig bzw. falsch beantwortet (seit 06.12.2026 gezählt) */
  right?: number;
  wrong?: number;
  /** Letzte Antwort richtig? */
  lastCorrect?: boolean;
}

export interface ReviewLog {
  id?: number;
  cardKey: string;
  deckId: string;
  ts: number;
  day: number;
  rating: Rating;
  wasNew: boolean;
  intervalBefore: number;
  intervalAfter: number;
  ease: number;
  mode: StudyMode;
}

export function cardKey(deckId: string, cardId: string): string {
  return `${deckId}::${cardId}`;
}
