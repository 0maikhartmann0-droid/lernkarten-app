// Freitext-Antworten vergleichen: Groß-/Kleinschreibung, Leerzeichen und Umlaut-Umschreibung zählen
// nicht als falsch, auf Wunsch auch ein einzelner Tippfehler in längeren Wörtern. Zahlen müssen
// immer exakt stimmen.
import { normalizeUnit, parseQuantity, sameNumber, type Quantity } from './numbers';

export type TypedVerdict = 'richtig' | 'tippfehler' | 'falsch';

/** Ab dieser Länge der Lösung wird ein Tippfehler toleriert – kurze Kürzel wie "dB" oder "MPa" müssen stimmen. */
const MIN_LENGTH_FOR_TYPO = 6;

export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase('de-DE')
    .replace(/[*_`]/g, '')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/\s+/g, '')
    .replace(/[.!]+$/, '');
}

export function levenshtein(a: string, b: string): number {
  const s = Array.from(a);
  const t = Array.from(b);
  let previous = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    const current = [i];
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
    }
    previous = current;
  }
  return previous[t.length]!;
}

export function checkTyped(input: string, expected: string, allowTypo = true): TypedVerdict {
  const given = normalizeAnswer(input);
  const target = normalizeAnswer(expected);
  if (given === '') return 'falsch';
  if (given === target) return 'richtig';
  const quantity = parseQuantity(expected);
  if (quantity) return sameQuantity(parseQuantity(input), quantity) ? 'richtig' : 'falsch';
  if (
    allowTypo &&
    Array.from(target).length >= MIN_LENGTH_FOR_TYPO &&
    markers(input) === markers(expected) &&
    levenshtein(given, target) <= 1
  ) {
    return 'tippfehler';
  }
  return 'falsch';
}

function sameQuantity(given: Quantity | undefined, target: Quantity): boolean {
  if (!given) return false;
  const value = target.values[0]!;
  if (!given.values.some((v) => sameNumber(v, value))) return false;
  const comparator = /[<>≤≥]/;
  if (comparator.test(given.prefix) && given.prefix !== target.prefix) return false;
  return normalizeUnit(given.unit) === normalizeUnit(target.unit);
}

// Zahlen, römische Ziffern und Einzelbuchstaben unterscheiden Fachbegriffe ("DIN 276" / "DIN 277",
// "Zone II" / "Zone III", "VOB/A" / "VOB/B") – das ist nie ein Tippfehler.
function markers(text: string): string {
  const found = text
    .toLocaleLowerCase('de-DE')
    .match(/\d+|(?<![a-zäöüß])(?:[ivx]{1,4}|[a-z])(?![a-zäöüß])/g);
  return (found ?? []).join('|');
}
