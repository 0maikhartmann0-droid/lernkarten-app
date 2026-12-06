import { describe, expect, it } from 'vitest';
import type { Card } from '../db/types';
import { chapterOrder, deckOverview, isWeak, overviewLine, weakCards } from './overview';

const DAY = 86_400_000;
const NOW = 1000 * DAY;
let order = 0;
const card = (id: string, chapter?: string): Card => ({
  id,
  key: `d::${id}`,
  deckId: 'd',
  order: order++,
  type: 'typed',
  front: id,
  back: id,
  tags: [],
  ...(chapter ? { chapter } : {}),
});
const state = (reps: number, due = 1000, lastReview = NOW, lapses = 0) => ({
  ease: 2.5,
  interval: 1,
  due,
  reps,
  lapses,
  lastReview,
});

describe('Kapitelreihenfolge', () => {
  const cards = [card('a', 'Statik'), card('b', 'Brandschutz'), card('c'), card('d', 'Holz')];

  it('folgt deck.chapters, sonst der ersten Karte; ohne Kapitel zuletzt', () => {
    expect(chapterOrder({ chapters: ['Holz', 'Fehlt'] }, cards)).toEqual([
      'Holz',
      'Statik',
      'Brandschutz',
      '',
    ]);
    expect(chapterOrder({}, cards)).toEqual(['Statik', 'Brandschutz', 'Holz', '']);
  });
});

describe('Übersicht', () => {
  const cards = [card('k1', 'A'), card('k2', 'A'), card('k3', 'B'), card('k4', 'B')];
  const states = new Map([
    ['d::k1', state(2, 1003)],
    ['d::k2', state(1, 1000)],
    ['d::k3', state(0, 1000)],
  ]);
  const overview = deckOverview({}, cards, states, 1000, NOW);

  it('zählt je Kapitel gelernt, sicher, fällig und Schwachstellen', () => {
    expect(
      overview.chapters.map((c) => [c.label, c.total, c.learned, c.safe, c.due, c.weak, c.status]),
    ).toEqual([
      ['A', 2, 2, 1, 1, 0, 'Gelernt'],
      ['B', 2, 0, 0, 1, 1, 'Noch üben'],
    ]);
    expect([overview.safe, overview.due, overview.fresh, overview.weak]).toEqual([1, 2, 1, 1]);
  });

  it('fasst das Deck in einer Zeile zusammen', () => {
    expect(overviewLine(overview, 'Prüfung in 12 Tagen')).toBe(
      '1 von 4 Karten sicher · 2 heute fällig · Prüfung in 12 Tagen',
    );
    expect(overviewLine({ ...overview, due: 0 })).toBe('1 von 4 Karten sicher');
  });

  it('nennt ein Deck ohne Kapitel „Alle Karten“', () => {
    expect(deckOverview({}, [card('x')], new Map(), 1000, NOW).chapters[0]!.label).toBe(
      'Alle Karten',
    );
  });
});

describe('Schwachstellen', () => {
  it('sind zuletzt falsche und lange nicht gesehene Karten, falsche zuerst', () => {
    expect(isWeak(undefined, NOW)).toBe(false);
    expect(isWeak(state(0), NOW)).toBe(true);
    expect(isWeak(state(3, 1010, NOW - 30 * DAY), NOW)).toBe(true);
    expect(isWeak(state(3, 1010, NOW - 3 * DAY), NOW)).toBe(false);
    const cards = [card('old'), card('wrong'), card('ok'), card('wrong2')];
    const states = new Map([
      ['d::old', state(3, 1010, NOW - 40 * DAY)],
      ['d::wrong', state(0, 1000, NOW, 1)],
      ['d::ok', state(2)],
      ['d::wrong2', state(0, 1000, NOW, 3)],
    ]);
    expect(weakCards(cards, states, NOW).map((c) => c.id)).toEqual(['wrong2', 'wrong', 'old']);
  });
});
