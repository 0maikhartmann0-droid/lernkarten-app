import { describe, expect, it } from 'vitest';
import type { Card, CardContent } from '../db/types';
import { answerKind, pickDistractors } from './distractors';

function seeded(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

let order = 0;
function card(back: string, extra: Partial<CardContent> = {}): Card {
  const id = `k${order}`;
  return {
    id,
    type: 'typed',
    front: `Frage ${id}`,
    back,
    tags: [],
    ...extra,
    key: `d::${id}`,
    deckId: 'd',
    order: order++,
  };
}

describe('answerKind', () => {
  it('erkennt die Form einer Antwort', () => {
    expect(answerKind('25 %')).toBe('zahl');
    expect(answerKind('214.108 €')).toBe('zahl');
    expect(answerKind('ca. 1,3 N/mm²')).toBe('zahl');
    expect(answerKind('HOAI')).toBe('abkuerzung');
    expect(answerKind('VOB/B')).toBe('abkuerzung');
    expect(answerKind('Kostenschätzung')).toBe('begriff');
    expect(answerKind('$R = \\frac{d}{\\lambda}$')).toBe('formel');
    expect(answerKind('- Qualität\n- Kosten')).toBe('liste');
    expect(answerKind('Sie regelt die Vergütung von Architekten und Ingenieuren.')).toBe('satz');
  });
});

describe('pickDistractors', () => {
  const pool = [
    card('Kostenschätzung', { front: 'Welche Kostenermittlung gehört zur Vorplanung?' }),
    card('Kostenberechnung', { front: 'Welche Kostenermittlung gehört zum Entwurf?' }),
    card('Kostenfeststellung', { front: 'Welche Kostenermittlung gehört zum Abschluss?' }),
    card('Kostenanschlag', { front: 'Welche Kostenermittlung gehört zur Vergabe?' }),
    card('HOAI'),
    card('25 %'),
    card('DIN 276'),
    card('Eine ausführliche Erklärung, warum die Bauzeit eingehalten werden muss.'),
    card('Bauherr'),
  ];

  it('nimmt nur Antworten gleicher Art, die ähnlichsten zuerst', () => {
    for (let seed = 1; seed < 30; seed++) {
      expect(pickDistractors(pool[0]!, 'Kostenschätzung', pool, seeded(seed)).sort()).toEqual([
        'Kostenanschlag',
        'Kostenberechnung',
        'Kostenfeststellung',
      ]);
    }
  });

  it('bevorzugt die im Deck hinterlegten falschen Antworten', () => {
    const own = card('KG 300', { distractors: ['KG 400', 'KG 200', 'KG 500'] });
    expect(pickDistractors(own, 'KG 300', [own, ...pool], seeded()).sort()).toEqual([
      'KG 200',
      'KG 400',
      'KG 500',
    ]);
  });

  it('ergänzt bei Zahlen Nachbarwerte in gleicher Schreibweise und Einheit', () => {
    for (let seed = 1; seed < 50; seed++) {
      const percent = pickDistractors(card('25 %'), '25 %', [], seeded(seed));
      expect(percent).toHaveLength(3);
      for (const p of percent) expect(p).toMatch(/^\d+ %$/);
      expect(percent).not.toContain('25 %');

      for (const p of pickDistractors(card('214.108 €'), '214.108 €', [], seeded(seed))) {
        expect(p).toMatch(/^\d{3}\.\d{3} €$/);
      }
      for (const p of pickDistractors(card('1,35'), '1,35', [], seeded(seed))) {
        expect(p).toMatch(/^\d,\d{2}$/);
      }
      const count = pickDistractors(card('5'), '5', [], seeded(seed));
      for (const p of count) expect(['3', '4', '6', '7', '8']).toContain(p);
    }
  });

  it('nimmt keine Zahl mit anderer Einheit und keine gleiche in anderer Schreibweise', () => {
    const deck = [card('1,30 m'), card('7 kN'), card('1,5 m'), card('2 m')];
    for (let seed = 1; seed < 30; seed++) {
      const found = pickDistractors(card('1,3 m'), '1,3 m', deck, seeded(seed));
      expect(found).not.toContain('7 kN');
      expect(found).not.toContain('1,30 m');
      expect(found).toContain('1,5 m');
    }
  });

  it('mischt bei Kennungen nur dieselbe Art und ergänzt Nachbarnummern', () => {
    const deck = [card('DIN 276'), card('KG 100'), card('KG 400'), card('KG 700')];
    for (let seed = 1; seed < 30; seed++) {
      const din = pickDistractors(card('DIN 277'), 'DIN 277', deck, seeded(seed));
      expect(din).toContain('DIN 276');
      expect(din).toHaveLength(3);
      for (const d of din) expect(d).toMatch(/^DIN \d{3}$/);
      expect(din).not.toContain('DIN 277');

      const group = pickDistractors(card('KG 300'), 'KG 300', deck, seeded(seed));
      expect(group.sort()).toEqual(['KG 100', 'KG 400', 'KG 700']);
    }
  });

  it('verzichtet lieber auf Multiple Choice, als Unpassendes zu mischen', () => {
    const deck = [card('Bauherr'), card('Architekt'), card('25 %'), card('HOAI')];
    expect(pickDistractors(deck[3]!, 'HOAI', deck, seeded())).toEqual([]);
  });
});
