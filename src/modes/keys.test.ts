import { describe, expect, it } from 'vitest';
import type { Card } from '../db/types';
import { shortcutChoice } from './keys';
import type { Question } from './quiz';

const card = {
  key: 'd::1',
  id: '1',
  deckId: 'd',
  order: 0,
  type: 'mc',
  front: 'F',
  tags: [],
} as Card;
const choice: Question = {
  kind: 'choice',
  card,
  prompt: 'F',
  options: ['a', 'b', 'c', 'd'],
  correct: 0,
};
const tf: Question = { kind: 'tf', card, prompt: 'F', answer: true };

describe('shortcutChoice', () => {
  it('wählt bei Multiple Choice mit 1–4 und A–D', () => {
    expect(['1', '4', 'a', 'd'].map((k) => shortcutChoice(choice, k))).toEqual([0, 3, 0, 3]);
    expect(shortcutChoice(choice, '5')).toBeNull();
    expect(shortcutChoice(choice, 'e')).toBeNull();
  });

  it('wählt bei Richtig/Falsch mit R/F, Pfeilen und 1/2', () => {
    expect(['r', 'arrowleft', '1'].map((k) => shortcutChoice(tf, k))).toEqual([0, 0, 0]);
    expect(['f', 'arrowright', '2'].map((k) => shortcutChoice(tf, k))).toEqual([1, 1, 1]);
    expect(shortcutChoice(tf, 'a')).toBeNull();
  });
});
