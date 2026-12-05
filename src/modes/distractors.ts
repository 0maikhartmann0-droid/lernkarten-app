// Falsche Antworten für Multiple Choice. Sie sollen nicht schon an der Form auffallen: Zahl zu Zahl
// mit gleicher Einheit, Abkürzung zu Abkürzung, Begriff zu Begriff, Satz zu ähnlich langem Satz.
import type { Card } from '../db/types';
import { parseCloze } from './cloze';
import { normalizeUnit, parseQuantity, plainText, sameNumber, type Quantity } from './numbers';
import { normalizeAnswer } from './typed';

export const MAX_DISTRACTORS = 3;
export const MIN_DISTRACTORS = 2;

// Beim Zählen der passenden Quizkarten wird jede Karte mit jeder verglichen – ohne Zwischenspeicher
// dauert das bei großen Decks auf dem Handy mehrere Sekunden.
const CACHE_LIMIT = 5000;

function cached<T>(compute: (text: string) => T): (text: string) => T {
  const cache = new Map<string, T>();
  return (text) => {
    let value = cache.get(text);
    if (value === undefined) {
      if (cache.size >= CACHE_LIMIT) cache.clear();
      value = compute(text);
      cache.set(text, value);
    }
    return value;
  };
}

const normalized = cached(normalizeAnswer);
const plain = cached(plainText);
export const answerKind = cached(classify);

export type AnswerKind = 'zahl' | 'formel' | 'liste' | 'abkuerzung' | 'begriff' | 'satz';

function classify(text: string): AnswerKind {
  const trimmed = text.trim();
  if (parseQuantity(trimmed)) return 'zahl';
  if (/\n/.test(trimmed) && /(^|\n)\s*([-*•]|\d+\.)\s/.test(trimmed)) return 'liste';
  // Formel mit höchstens ein paar Zeichen drumherum; ein Satz mit Formelzeichen bleibt ein Satz.
  if (trimmed.includes('$') && trimmed.replace(/\$[^$]*\$/g, '').replace(/\s/g, '').length < 15) {
    return 'formel';
  }
  const plain = plainText(trimmed);
  const words = plain.split(/\s+/);
  if (words.length <= 2 && plain.length <= 14 && /\p{Lu}.*\p{Lu}/u.test(plain)) return 'abkuerzung';
  if (words.length <= 4 && plain.length <= 40) return 'begriff';
  return 'satz';
}

/** Kurz und ohne Formel: Das lässt sich sinnvoll eintippen. */
export function isTypeable(text: string): boolean {
  if (/[$\\\n]/.test(text)) return false;
  const kind = answerKind(text);
  return kind === 'zahl' || kind === 'abkuerzung' || kind === 'begriff';
}

/**
 * Wählt bis zu drei falsche Antworten: zuerst die im Deck hinterlegten ("distractors"), dann
 * Antworten gleicher Art aus dem Deck, bei Zahlen notfalls Nachbarwerte. Weniger als zwei heißt:
 * Für diese Karte gibt es kein faires Multiple Choice.
 */
export function pickDistractors(
  card: Card,
  correct: string,
  deckCards: readonly Card[],
  random: () => number,
): string[] {
  const picked: string[] = [];
  const add = (text: string) => {
    if (picked.length >= MAX_DISTRACTORS || sameAnswer(text, correct)) return;
    if (picked.some((p) => sameAnswer(p, text))) return;
    picked.push(text);
  };

  for (const own of shuffled(card.distractors ?? [], random)) add(own);
  // Selbst geschriebene Antworten werden nicht mit automatisch gewählten verdünnt.
  if (picked.length >= MIN_DISTRACTORS) return picked;

  const kind = answerKind(correct);
  const quantity = kind === 'zahl' ? parseQuantity(correct) : undefined;
  const candidates = rank(card, correct, kind, deckCards, random);
  if (quantity) {
    // Erst Werte aus dem Deck in ähnlicher Größe, dann Nachbarwerte, dann der Rest.
    for (const c of candidates) if (isNear(parseQuantity(c)!, quantity)) add(c);
    for (const n of neighbours(correct, quantity, random)) add(n);
  }
  for (const c of candidates) add(c);
  for (const c of codeNeighbours(correct, random)) add(c);
  return picked.length >= MIN_DISTRACTORS ? picked : [];
}

function rank(
  card: Card,
  correct: string,
  kind: AnswerKind,
  deckCards: readonly Card[],
  random: () => number,
): string[] {
  const front = normalized(card.front);
  const scored: { text: string; score: number }[] = [];
  for (const other of deckCards) {
    // Eine Karte mit derselben Frage kennt womöglich eine zweite richtige Antwort.
    if (other.key === card.key || normalized(other.front) === front) continue;
    for (const text of answersOf(other)) {
      if (!fits(correct, kind, text)) continue;
      const shared = other.tags.filter((t) => card.tags.includes(t)).length;
      const score =
        3 * similarity(card.front, other.front) +
        3 * similarity(correct, text) +
        Math.min(shared, 3) +
        (card.chapter !== undefined && other.chapter === card.chapter ? 1 : 0) +
        lengthRatio(correct, text) +
        random() * 0.5;
      scored.push({ text, score });
    }
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.text);
}

/** Die richtigen Antworten einer Karte – nur solche taugen anderswo als glaubwürdig falsche. */
function answersOf(card: Card): string[] {
  switch (card.type) {
    case 'basic':
    case 'typed':
      return card.back ? [card.back] : [];
    case 'mc': {
      const text = typeof card.answer === 'number' ? card.choices?.[card.answer] : undefined;
      return text ? [text] : [];
    }
    case 'cloze':
      return parseCloze(card.front).flatMap((s) => (s.kind === 'cloze' ? [s.answer] : []));
    case 'tf':
      return [];
  }
}

function fits(correct: string, kind: AnswerKind, candidate: string): boolean {
  if (answerKind(candidate) !== kind) return false;
  switch (kind) {
    case 'zahl':
      return (
        normalizeUnit(parseQuantity(candidate)!.unit) ===
        normalizeUnit(parseQuantity(correct)!.unit)
      );
    case 'abkuerzung':
    case 'begriff':
      // Neben "DIN 276" wären "KG 300" oder "Holzfeuchte" sofort erkennbar.
      if (!/\d/.test(correct)) return !/\d/.test(candidate);
      return skeleton(candidate) === skeleton(correct);
    case 'satz':
      return lengthRatio(correct, candidate) >= 0.4;
    case 'formel':
    case 'liste':
      return true;
  }
}

function sameAnswer(a: string, b: string): boolean {
  if (normalized(a) === normalized(b)) return true;
  const x = parseQuantity(a);
  const y = parseQuantity(b);
  return (
    x !== undefined &&
    y !== undefined &&
    sameNumber(x.values[0]!, y.values[0]!) &&
    normalizeUnit(x.unit) === normalizeUnit(y.unit)
  );
}

function isNear(candidate: Quantity, correct: Quantity): boolean {
  const a = Math.abs(candidate.values[0]!);
  const b = Math.abs(correct.values[0]!);
  return a <= b * 3 && a >= b / 3;
}

/** Plausible falsche Werte rund um die richtige Zahl, in derselben Schreibweise. */
function neighbours(correct: string, quantity: Quantity, random: () => number): string[] {
  const value = quantity.values[0]!;
  const { raw, unit } = quantity;
  if (!correct.includes(raw)) return [];
  const thousands = quantity.values[0] !== Number(raw) && /[1-9]\d{0,2}\.\d{3}/.test(raw);
  const decimalMark = /,\d*$/.test(raw) ? ',' : !thousands && raw.includes('.') ? '.' : '';
  const decimals = decimalMark ? raw.length - raw.lastIndexOf(decimalMark) - 1 : 0;
  const integer = decimals === 0 && Number.isInteger(value);

  let values: number[];
  if (integer && unit === '' && value >= 1900 && value <= 2100) {
    values = [-5, -3, -2, 2, 3, 5].map((d) => value + d);
  } else if (integer && Math.abs(value) <= 12) {
    values = [-2, -1, 1, 2, 3].map((d) => value + d);
  } else {
    values = [0.5, 0.75, 0.8, 1.2, 1.25, 1.5, 2].map((f) => value * f);
  }

  const results: string[] = [];
  for (const v of shuffled(values, random)) {
    const rounded = Number(v.toFixed(decimals));
    if (sameNumber(rounded, value)) continue;
    if (value > 0 && rounded <= 0) continue;
    if (unit === '%' && value <= 100 && rounded > 100) continue;
    let text = rounded.toLocaleString('de-DE', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: thousands,
    });
    if (decimalMark === '.') text = text.replace(',', '.');
    results.push(correct.replace(raw, text));
  }
  return results;
}

/** Der Text ohne die konkreten Zahlen: "DIN 276" → "din #" */
function skeleton(text: string): string {
  return plainText(text).toLocaleLowerCase('de-DE').replace(/\d+/g, '#');
}

/** Kennungen wie "DIN 277" oder "KG 300": benachbarte Nummern, falls das Deck zu wenige hat. */
function codeNeighbours(correct: string, random: () => number): string[] {
  const match = /^(\p{Lu}[\p{L}./]{0,5} )(\d{2,4})$/u.exec(plainText(correct));
  if (!match) return [];
  const [, name, digits] = match;
  const value = Number(digits);
  const step = value % 100 === 0 ? 100 : 1;
  return shuffled([-2, -1, 1, 2], random)
    .map((d) => value + d * step)
    .filter((v) => v > 0)
    .map((v) => `${name}${v}`);
}

/** Dice-Ähnlichkeit über Dreiergruppen von Zeichen, 0 bis 1. */
function similarity(a: string, b: string): number {
  const x = trigrams(a);
  const y = trigrams(b);
  if (x.size === 0 || y.size === 0) return 0;
  let common = 0;
  for (const gram of x) if (y.has(gram)) common++;
  return (2 * common) / (x.size + y.size);
}

const trigrams = cached((text: string): Set<string> => {
  const s = ` ${normalized(text)} `;
  const grams = new Set<string>();
  for (let i = 0; i + 3 <= s.length; i++) grams.add(s.slice(i, i + 3));
  return grams;
});

function lengthRatio(a: string, b: string): number {
  const x = plain(a).length;
  const y = plain(b).length;
  return Math.min(x, y) / Math.max(x, y, 1);
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}
