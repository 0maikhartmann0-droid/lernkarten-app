import { describe, expect, it } from 'vitest';
import type { Card, CardContent } from '../db/types';
import {
  countsForSchedule,
  groupStatus,
  nextRound,
  planItem,
  roundLabel,
  splitIntoGroups,
  startRetrieval,
  startRounds,
} from './groups';

let order = 0;
function card(content: Partial<CardContent> & { id: string }): Card {
  return {
    type: 'typed',
    front: `Frage ${content.id}`,
    back: `Begriff ${content.id}`,
    tags: [],
    ...content,
    key: `d::${content.id}`,
    deckId: 'd',
    order: order++,
  };
}

const many = (n: number, extra: Partial<CardContent> = {}, prefix = 'c') =>
  Array.from({ length: n }, (_, i) => card({ id: `${prefix}${i}`, ...extra }));

const sizes = (n: number) => splitIntoGroups(many(n)).map((g) => g.cards.length);

describe('splitIntoGroups', () => {
  it('bildet Gruppen von etwa zehn ohne winzigen Rest', () => {
    expect(sizes(4)).toEqual([4]);
    expect(sizes(10)).toEqual([10]);
    expect(sizes(12)).toEqual([12]);
    expect(sizes(14)).toEqual([7, 7]);
    expect(sizes(25)).toEqual([9, 8, 8]);
    expect(sizes(23)).toEqual([12, 11]);
    expect(sizes(40)).toEqual([10, 10, 10, 10]);
  });

  it('behält die Reihenfolge und verliert keine Karte', () => {
    const cards = many(37);
    const split = splitIntoGroups([...cards].reverse());
    expect(split.flatMap((g) => g.cards.map((c) => c.id))).toEqual(cards.map((c) => c.id));
  });

  it('mischt keine Kapitel und nummeriert über das Deck', () => {
    const cards = [...many(12, { chapter: 'HOAI' }, 'a'), ...many(5, { chapter: 'VOB' }, 'b')];
    expect(splitIntoGroups(cards).map((g) => [g.number, g.chapter, g.cards.length])).toEqual([
      [1, 'HOAI', 12],
      [2, 'VOB', 5],
    ]);
  });
});

describe('Rundenablauf', () => {
  const deck = many(4);
  const items = deck.map((c) => planItem(c, deck, () => 0.5));

  it('fragt erst alle als Auswahl, dann alle zum Eintippen', () => {
    const first = startRounds(items)!;
    expect(first.stage).toBe('auswahl');
    expect(first.items).toHaveLength(4);
    const second = nextRound(first, new Set())!;
    expect(second.stage).toBe('tippen');
    expect(second.items).toHaveLength(4);
    expect(nextRound(second, new Set())).toBeNull();
  });

  const ids = (round: ReturnType<typeof nextRound>) =>
    round && [round.stage, round.items.map((i) => i.card.id)];

  it('wiederholt falsche Auswahl sofort noch einmal als Auswahl', () => {
    const first = startRounds(items)!;
    const again = nextRound(first, new Set([deck[1]!.key]))!;
    expect(ids(again)).toEqual(['auswahl', [deck[1]!.id]]);
    const typing = nextRound(again, new Set())!;
    expect([typing.stage, typing.items.length]).toEqual(['tippen', 4]);
  });

  it('lässt falsch Getipptes wieder tippen, nicht auswählen', () => {
    const typing = nextRound(startRounds(items)!, new Set())!;
    const again = nextRound(typing, new Set([deck[2]!.key]))!;
    expect(ids(again)).toEqual(['tippen', [deck[2]!.id]]);
    expect(nextRound(again, new Set())).toBeNull();
  });

  it('gibt erst nach zweimal falsch Tippen einmal Auswahl als Hilfe, dann wieder Tippen', () => {
    const typing = nextRound(startRounds(items)!, new Set())!;
    const wrong = new Set([deck[2]!.key, deck[3]!.key]);
    const second = nextRound(typing, wrong)!;
    expect(ids(second)).toEqual(['tippen', [deck[2]!.id, deck[3]!.id]]);
    // c2 ist jetzt richtig, c3 zum zweiten Mal in Folge falsch
    const help = nextRound(second, new Set([deck[3]!.key]))!;
    expect(ids(help)).toEqual(['hilfe', [deck[3]!.id]]);
    expect(countsForSchedule(help, deck[3]!.key)).toBe(false);
    const after = nextRound(help, new Set())!;
    expect(ids(after)).toEqual(['tippen', [deck[3]!.id]]);
    // Nach der Hilfe zählt ein Fehler wieder als erster: erst Tippen, keine Hilfe
    expect(ids(nextRound(after, new Set([deck[3]!.key])))).toEqual(['tippen', [deck[3]!.id]]);
  });

  it('zählt die Fehler je Karte', () => {
    const typing = nextRound(startRounds(items)!, new Set())!;
    const once = nextRound(typing, new Set([deck[0]!.key, deck[1]!.key]))!;
    const twice = nextRound(once, new Set([deck[1]!.key]))!;
    expect(ids(twice)).toEqual(['hilfe', [deck[1]!.id]]);
  });

  it('wiederholt eine falsche Hilfe-Auswahl, bevor wieder getippt wird', () => {
    const typing = nextRound(startRounds(items)!, new Set())!;
    const k = new Set([deck[0]!.key]);
    const help = nextRound(nextRound(typing, k)!, k)!;
    expect(ids(nextRound(help, k))).toEqual(['hilfe', [deck[0]!.id]]);
  });

  it('tippt ohne passende Auswahlantworten weiter, auch nach zwei Fehlern', () => {
    const alone = card({ id: 'z', back: 'Holzfeuchte' });
    const first = startRounds([planItem(alone, [alone], () => 0)])!;
    const k = new Set([alone.key]);
    expect(ids(nextRound(nextRound(first, k)!, k))).toEqual(['tippen', ['z']]);
  });

  it('zählt die Auswahl nicht für die Lernplanung, wenn danach getippt wird', () => {
    const first = startRounds(items)!;
    expect(countsForSchedule(first, deck[0]!.key)).toBe(false);
    expect(countsForSchedule(nextRound(first, new Set())!, deck[0]!.key)).toBe(true);
  });

  it('schließt Richtig/Falsch mit der Auswahl ab', () => {
    const tf = card({ id: 'tf', type: 'tf', answer: true });
    const round = startRounds([planItem(tf, [tf], () => 0.5)])!;
    expect(countsForSchedule(round, tf.key)).toBe(true);
    expect(nextRound(round, new Set())).toBeNull();
  });

  it('lässt lange Antworten selbst bewerten und MC mit langer Antwort nicht tippen', () => {
    const long = card({
      id: 'l',
      type: 'basic',
      back: 'Eine lange Erklärung mit vielen Wörtern, die niemand wörtlich eintippt.',
    });
    expect(planItem(long, [long], () => 0).type?.kind).toBe('self');
    const mc = card({
      id: 'm',
      type: 'mc',
      choices: ['Die Vergabe von Bauleistungen an Unternehmen', 'B'],
      answer: 0,
    });
    expect(planItem(mc, [mc], () => 0).type).toBeNull();
    const short = card({ id: 's', type: 'mc', choices: ['VOB/B', 'VOB/C'], answer: 0 });
    expect(planItem(short, [short], () => 0).type).toMatchObject({ answer: 'VOB/B' });
  });

  it('startet ohne passende Auswahlantworten direkt mit dem Eintippen', () => {
    const alone = card({ id: 'z', back: 'Holzfeuchte' });
    expect(startRounds([planItem(alone, [alone], () => 0)])!.stage).toBe('tippen');
  });
});

describe('groupStatus', () => {
  const group = splitIntoGroups(many(2))[0]!;
  const state = (reps: number, due: number) => ({ ease: 2.5, interval: 1, due, reps, lapses: 0 });
  const [a, b] = group.cards;

  it('unterscheidet Neu, Noch üben und Gelernt und zählt Fällige', () => {
    expect(groupStatus(group, new Map(), 10)).toEqual({ status: 'Neu', due: 0 });
    expect(groupStatus(group, new Map([[a!.key, state(1, 11)]]), 10).status).toBe('Noch üben');
    const both = new Map([
      [a!.key, state(1, 10)],
      [b!.key, state(2, 12)],
    ]);
    expect(groupStatus(group, both, 10)).toEqual({ status: 'Gelernt', due: 1 });
  });
});

describe('Wiederholung', () => {
  const deck = many(3, {}, 'w');
  const tf = card({ id: 'wtf', type: 'tf', answer: false });
  const items = [...deck, tf].map((c) => planItem(c, [...deck, tf], () => 0.5));

  it('fragt gleich zum Abrufen, Richtig/Falsch mit seiner Auswahl', () => {
    const round = startRetrieval(items)!;
    expect([round.stage, roundLabel(round), round.items.length]).toEqual([
      'tippen',
      'Wiederholung',
      4,
    ]);
    expect(countsForSchedule(round, tf.key)).toBe(true);
  });

  it('bleibt auch nach Fehlern eine Wiederholung', () => {
    const round = startRetrieval(items)!;
    const again = nextRound(round, new Set([deck[0]!.key]))!;
    expect([again.stage, roundLabel(again)]).toEqual(['tippen', 'Wiederholung']);
    const help = nextRound(again, new Set([deck[0]!.key]))!;
    expect(roundLabel(help)).toBe('Hilfe');
    expect(roundLabel(nextRound(help, new Set())!)).toBe('Wiederholung');
  });
});
