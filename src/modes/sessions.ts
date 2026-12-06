// Lernmodi: Welche Karten kommen als Nächstes dran, und wie? Reine Funktionen ohne Oberfläche.
import type { Card, Deck } from '../db/types';
import { isFinalTestDay, newPerDayForExam } from '../srs/exam';
import { chapterOf, chapterOrder, sortByChapter, weakCards } from '../srs/overview';
import type { SrsState } from '../srs/sm2';
import { GROUP_SIZE, splitIntoGroups, groupStatus } from './groups';
import { shuffle } from './quiz';

export type LearnMode = 'langfristig' | 'schnell' | 'fehler';

export const LEARN_MODES: readonly { mode: LearnMode; label: string; info: string }[] = [
  {
    mode: 'langfristig',
    label: 'Langfristig lernen',
    info: 'Fällige Karten gemischt aus allen Kapiteln nur durch Abrufen, dazu täglich neue – über Tage verteilt bleibt es am längsten hängen.',
  },
  {
    mode: 'schnell',
    label: 'Schnelllernen',
    info: 'Alle Kapitel der Reihe nach in 10er-Gruppen, erst auswählen, dann eintippen, Fehler sofort wiederholen – für kurz vor der Prüfung.',
  },
  {
    mode: 'fehler',
    label: 'Nur Fehler und Schwachstellen',
    info: 'Nur Karten, die zuletzt falsch waren oder lange nicht drankamen, gemischt und zum Eintippen.',
  },
];

export const isLearnMode = (value: unknown): value is LearnMode =>
  LEARN_MODES.some((m) => m.mode === value);

/** Wie viele Karten eine Wiederholungs- oder Fehlerrunde höchstens hat. */
export const REVIEW_BLOCK = 20;

/**
 * Ein Block ist eine Lerneinheit am Stück:
 * - lernen: neue Karten, erst auswählen, dann eintippen,
 * - wiederholen: nur abrufen (eintippen bzw. selbst bewerten).
 */
export interface Block {
  kind: 'lernen' | 'wiederholen';
  title: string;
  cards: Card[];
  /** Nummer der 10er-Gruppe im Deck (nur Schnelllernen) */
  group?: number;
}

export interface LearnContext {
  deck: Pick<Deck, 'chapters'>;
  cards: readonly Card[];
  states: ReadonlyMap<string, SrsState & { lastReview?: number }>;
  today: number;
  now: number;
  /** Heute schon begonnene neue Karten */
  newToday: number;
  newPerDay: number;
  examDay?: number;
  /** Nur dieses Kapitel ('' = ohne Kapitel) */
  chapter?: string;
  /** Zusätzliche neue Karten über das Tageslimit hinaus */
  extraNew?: number;
  random: () => number;
}

const inScope = (ctx: LearnContext) => {
  const sorted = sortByChapter(ctx.deck, ctx.cards);
  return ctx.chapter === undefined ? sorted : sorted.filter((c) => chapterOf(c) === ctx.chapter);
};

const chapterSuffix = (cards: readonly Card[]) => {
  const name = cards[0] ? chapterOf(cards[0]) : '';
  return name && cards.every((c) => chapterOf(c) === name) ? ` · ${name}` : '';
};

/** Nächster Block im gewählten Modus, null = nichts mehr zu tun. */
export function nextBlock(mode: LearnMode, ctx: LearnContext): Block | null {
  const cards = inScope(ctx);
  switch (mode) {
    case 'schnell': {
      // Gruppen über das ganze Deck bilden, damit die Nummern auch beim Lernen eines Kapitels gleich bleiben.
      const all = splitIntoGroups(ctx.cards, chapterOrder(ctx.deck, ctx.cards));
      const group = all.find(
        (g) =>
          (ctx.chapter === undefined || chapterOf(g.cards[0]!) === ctx.chapter) &&
          groupStatus(g, ctx.states, ctx.today).status !== 'Gelernt',
      );
      if (!group) return null;
      return {
        kind: 'lernen',
        title: `Gruppe ${group.number}${group.chapter ? ` · ${group.chapter}` : ''}`,
        cards: group.cards,
        group: group.number,
      };
    }
    case 'fehler': {
      const weak = weakCards(cards, ctx.states, ctx.now).slice(0, REVIEW_BLOCK);
      if (weak.length === 0) return null;
      return {
        kind: 'wiederholen',
        title: 'Fehler und Schwachstellen',
        cards: shuffle(weak, ctx.random),
      };
    }
    case 'langfristig': {
      // Erst Fälliges: gemischt über die Kapitel (verschachtelt), nur abrufen.
      const due = cards.filter((c) => {
        const s = ctx.states.get(c.key);
        return s !== undefined && s.due <= ctx.today;
      });
      if (due.length > 0) {
        return {
          kind: 'wiederholen',
          title: 'Wiederholung',
          cards: shuffle(due, ctx.random).slice(0, REVIEW_BLOCK),
        };
      }
      // Dann neue Karten, kapitelweise in kleinen Gruppen.
      const fresh = cards.filter((c) => !ctx.states.has(c.key));
      const perDay = newPerDayForExam(ctx.newPerDay, fresh.length, ctx.today, ctx.examDay);
      const slots = perDay - ctx.newToday + (ctx.extraNew ?? 0);
      if (fresh.length === 0 || slots <= 0) return null;
      const chapter = chapterOf(fresh[0]!);
      const take = fresh
        .filter((c) => chapterOf(c) === chapter)
        .slice(0, Math.min(GROUP_SIZE, slots));
      return { kind: 'lernen', title: `Neue Karten${chapterSuffix(take)}`, cards: take };
    }
  }
}

/** Neue Karten, die heute wegen des Tageslimits noch warten (nur Langfristig). */
export function waitingNew(ctx: LearnContext): number {
  return inScope(ctx).filter((c) => !ctx.states.has(c.key)).length;
}

/** Abschlusstest am Tag vor der Prüfung: alle Karten einmal, gemischt, nur abrufen. */
export function finalTest(ctx: LearnContext): Block | null {
  if (!isFinalTestDay(ctx.today, ctx.examDay) || ctx.cards.length === 0) return null;
  return { kind: 'wiederholen', title: 'Abschlusstest', cards: shuffle(inScope(ctx), ctx.random) };
}
