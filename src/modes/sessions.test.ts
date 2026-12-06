import { describe, expect, it } from 'vitest';
import type { Card } from '../db/types';
import { finalTest, nextBlock, type LearnContext } from './sessions';

const DAY = 86_400_000;
let order = 0;
const card = (id: string, chapter: string): Card => ({
  id,
  key: `d::${id}`,
  deckId: 'd',
  order: order++,
  type: 'typed',
  front: `Frage ${id}`,
  back: `Antwort ${id}`,
  tags: [],
  chapter,
});
const cards = [
  ...Array.from({ length: 12 }, (_, i) => card(`a${i}`, 'A')),
  ...Array.from({ length: 5 }, (_, i) => card(`b${i}`, 'B')),
];
const state = (reps: number, due: number) => ({
  ease: 2.5,
  interval: 1,
  due,
  reps,
  lapses: 0,
  lastReview: 100 * DAY,
});
const ctx = (extra: Partial<LearnContext> = {}): LearnContext => ({
  deck: { chapters: ['B', 'A'] },
  cards,
  states: new Map(),
  today: 100,
  now: 100 * DAY,
  newToday: 0,
  newPerDay: 20,
  random: () => 0.5,
  ...extra,
});
const ids = (block: ReturnType<typeof nextBlock>) => block?.cards.map((c) => c.id);

describe('Schnelllernen', () => {
  it('geht die Kapitel in 10er-Gruppen der Reihe nach durch', () => {
    const first = nextBlock('schnell', ctx())!;
    expect([first.kind, first.title, first.cards.length]).toEqual(['lernen', 'Gruppe 1 · B', 5]);
    const learned = new Map(cards.slice(12).map((c) => [c.key, state(1, 101)]));
    expect(nextBlock('schnell', ctx({ states: learned }))!.title).toBe('Gruppe 2 · A');
  });

  it('lernt auf Wunsch nur ein Kapitel', () => {
    expect(nextBlock('schnell', ctx({ chapter: 'A' }))!.cards.every((c) => c.chapter === 'A')).toBe(
      true,
    );
  });
});

describe('Langfristig lernen', () => {
  it('wiederholt erst Fälliges, gemischt aus allen Kapiteln und nur abrufend', () => {
    const states = new Map([
      ['d::a0', state(2, 99)],
      ['d::b0', state(1, 100)],
      ['d::a1', state(1, 103)],
    ]);
    const block = nextBlock('langfristig', ctx({ states }))!;
    expect(block.kind).toBe('wiederholen');
    expect(ids(block)?.sort()).toEqual(['a0', 'b0']);
  });

  it('bringt danach neue Karten kapitelweise, höchstens bis zum Tageslimit', () => {
    const block = nextBlock('langfristig', ctx())!;
    expect([block.kind, block.title, block.cards.length]).toEqual(['lernen', 'Neue Karten · B', 5]);
    expect(nextBlock('langfristig', ctx({ newToday: 17, newPerDay: 20 }))!.cards).toHaveLength(3);
    expect(nextBlock('langfristig', ctx({ newToday: 20 }))).toBeNull();
    expect(nextBlock('langfristig', ctx({ newToday: 20, extraNew: 10 }))).not.toBeNull();
  });

  it('erhöht das Tageslimit, wenn sonst bis zur Prüfung nicht alles drankommt', () => {
    // 17 neue Karten, Prüfung in 3 Tagen → letzter Wiederholungstag morgen → 9 pro Tag
    expect(
      nextBlock('langfristig', ctx({ newPerDay: 2, newToday: 2, examDay: 103 })),
    ).not.toBeNull();
  });

  it('bietet am Tag vor der Prüfung den Abschlusstest mit allen Karten', () => {
    expect(finalTest(ctx({ examDay: 105 }))).toBeNull();
    const test = finalTest(ctx({ examDay: 101 }))!;
    expect([test.kind, test.title, test.cards.length]).toEqual([
      'wiederholen',
      'Abschlusstest',
      17,
    ]);
  });
});

describe('Nur Fehler', () => {
  it('nimmt nur zuletzt falsche oder lange nicht gesehene Karten', () => {
    const states = new Map([
      ['d::a0', state(0, 100)],
      ['d::a1', state(2, 110)],
      ['d::b1', { ...state(2, 110), lastReview: 50 * DAY }],
    ]);
    expect(ids(nextBlock('fehler', ctx({ states })))?.sort()).toEqual(['a0', 'b1']);
    expect(nextBlock('fehler', ctx({ states, chapter: 'B' }))!.cards.map((c) => c.id)).toEqual([
      'b1',
    ]);
    expect(nextBlock('fehler', ctx())).toBeNull();
  });
});
