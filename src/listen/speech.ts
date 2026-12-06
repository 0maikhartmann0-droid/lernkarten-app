// Sprechtext für den Hörmodus: Aus Kartentext wird Text, den die eingebaute Sprachausgabe
// (window.speechSynthesis) sinnvoll vorliest – ohne Markdown, Formelzeichen und Kürzel-Salat.
// Reine Funktionen, keine Browser-APIs.
import type { Card } from '../db/types';
import { parseCloze } from '../modes/cloze';
import { replaceMath } from '../modes/math';

const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
const TEENS = [
  'zehn',
  'elf',
  'zwölf',
  'dreizehn',
  'vierzehn',
  'fünfzehn',
  'sechzehn',
  'siebzehn',
  'achtzehn',
  'neunzehn',
];
const TENS = [
  '',
  '',
  'zwanzig',
  'dreißig',
  'vierzig',
  'fünfzig',
  'sechzig',
  'siebzig',
  'achtzig',
  'neunzig',
];

function below100(n: number): string {
  if (n < 10) return ONES[n]!;
  if (n < 20) return TEENS[n - 10]!;
  const ten = TENS[Math.floor(n / 10)]!;
  const one = n % 10;
  if (one === 0) return ten;
  return `${one === 1 ? 'ein' : ONES[one]}und${ten}`;
}

function below1000(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const head = hundred === 0 ? '' : `${hundred === 1 ? 'ein' : ONES[hundred]}hundert`;
  if (rest === 0) return head || 'null';
  return head + below100(rest);
}

/** Ganze Zahl als deutsches Zahlwort (bis 999 999 999), z. B. 300 → "dreihundert". */
export function numberWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 1e9) return String(n);
  if (n < 1000) return below1000(n);
  if (n < 1e6) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    return `${thousands === 1 ? 'ein' : below1000(thousands)}tausend${rest ? below1000(rest) : ''}`;
  }
  const millions = Math.floor(n / 1e6);
  const rest = n % 1e6;
  const head = millions === 1 ? 'eine Million' : `${below1000(millions)} Millionen`;
  return rest ? `${head} ${numberWords(rest)}` : head;
}

/** "1,35" → "eins Komma drei fünf", "1.000" → "eintausend", "-5" → "minus fünf". */
export function spokenNumber(raw: string): string {
  let text = raw;
  let sign = '';
  if (/^[-−]/.test(text)) {
    sign = 'minus ';
    text = text.slice(1);
  }
  // Tausenderpunkte bzw. -leerzeichen: 1.000 / 12 500
  if (/^\d{1,3}(?:[. \u00a0]\d{3})+(?:,\d+)?$/.test(text)) text = text.replace(/[. \u00a0]/g, '');
  const [whole = '', fraction] = text.split(/[,.]/);
  const head = whole === '' ? 'null' : numberWords(Number(whole));
  if (fraction === undefined) return sign + head;
  const digits = [...fraction].map((d) => ONES[Number(d)]).join(' ');
  return `${sign}${head} Komma ${digits}`;
}

/** Abkürzungen, die die Sprachausgabe falsch oder als Wort lesen würde. Reihenfolge zählt. */
const ABBREVIATIONS: readonly [RegExp, string][] = [
  [/\bz\.\s?B\./g, 'zum Beispiel'],
  [/\bd\.\s?h\./g, 'das heißt'],
  [/\bu\.\s?a\./g, 'unter anderem'],
  [/\bi\.\s?d\.\s?R\./g, 'in der Regel'],
  [/\bbzw\./g, 'beziehungsweise'],
  [/\bggf\./g, 'gegebenenfalls'],
  [/\bca\./g, 'circa'],
  [/\binkl\./g, 'inklusive'],
  [/\bmind\./g, 'mindestens'],
  [/\bmax\./g, 'maximal'],
  [/\bmin\./g, 'minimal'],
  [/\bvgl\./g, 'vergleiche'],
  [/\busw\./g, 'und so weiter'],
  [/\bNr\./g, 'Nummer'],
  [/\bAbs\./g, 'Absatz'],
  [/\bAbb\./g, 'Abbildung'],
  [/\bS\.(?=\s*\d)/g, 'Seite'],
  [/§§/g, 'Paragrafen'],
  [/§/g, 'Paragraf'],
  [/\bLPH\b/g, 'Leistungsphase'],
  [/\bLph\b/g, 'Leistungsphase'],
  [/\bNKL\b/g, 'Nutzungsklasse'],
  [/\bKLED\b/g, 'Klasse der Lasteinwirkungsdauer'],
  [/\bGK\b/g, 'Gebäudeklasse'],
  [/\bMBO\b/g, 'Musterbauordnung'],
  [/\bBayBO\b/g, 'Bayerische Bauordnung'],
  [/\bLBO\b/g, 'Landesbauordnung'],
  [/\bGEG\b/g, 'Gebäudeenergiegesetz'],
  [/\bDIN\b/g, 'Din'],
  [/\bISO\b/g, 'Iso'],
];

/** Großbuchstaben-Kürzel, die als Wort gelesen werden sollen (nicht buchstabieren). */
const READ_AS_WORD = new Set(['Din', 'Iso', 'NATO', 'UNESCO', 'LED', 'PIN', 'ZIP']);

const UNITS: readonly [string, string][] = [
  ['kN/m²', 'Kilonewton pro Quadratmeter'],
  ['kN/m³', 'Kilonewton pro Kubikmeter'],
  ['kN/m', 'Kilonewton pro Meter'],
  ['N/mm²', 'Newton pro Quadratmillimeter'],
  ['kg/m³', 'Kilogramm pro Kubikmeter'],
  ['kg/m²', 'Kilogramm pro Quadratmeter'],
  ['W/(m²K)', 'Watt pro Quadratmeter Kelvin'],
  ['W/(m²·K)', 'Watt pro Quadratmeter Kelvin'],
  ['W/(mK)', 'Watt pro Meter Kelvin'],
  ['W/(m·K)', 'Watt pro Meter Kelvin'],
  ['m²K/W', 'Quadratmeter Kelvin pro Watt'],
  ['kNm', 'Kilonewtonmeter'],
  ['MPa', 'Megapascal'],
  ['kPa', 'Kilopascal'],
  ['kWh', 'Kilowattstunden'],
  ['mm²', 'Quadratmillimeter'],
  ['cm²', 'Quadratzentimeter'],
  ['m²', 'Quadratmeter'],
  ['m³', 'Kubikmeter'],
  ['°C', 'Grad Celsius'],
  ['dB', 'Dezibel'],
  ['kN', 'Kilonewton'],
  ['kW', 'Kilowatt'],
  ['kg', 'Kilogramm'],
  ['mm', 'Millimeter'],
  ['cm', 'Zentimeter'],
  ['km', 'Kilometer'],
  ['min', 'Minuten'],
  ['m', 'Meter'],
  ['N', 'Newton'],
  ['W', 'Watt'],
  ['K', 'Kelvin'],
  ['t', 'Tonnen'],
  ['h', 'Stunden'],
  ['s', 'Sekunden'],
  ['%', 'Prozent'],
  ['‰', 'Promille'],
  ['°', 'Grad'],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// Einheit nur direkt hinter einer Zahl, damit "m" oder "t" in Wörtern unberührt bleiben.
const UNIT_AFTER_NUMBER = new RegExp(
  `(\\d)\\s?(${UNITS.map(([u]) => escape(u)).join('|')})(?![\\p{L}\\d²³])`,
  'gu',
);
const UNIT_NAMES = new Map(UNITS);

const GREEK: Record<string, string> = {
  alpha: 'Alpha',
  beta: 'Beta',
  gamma: 'Gamma',
  delta: 'Delta',
  Delta: 'Delta',
  epsilon: 'Epsilon',
  varepsilon: 'Epsilon',
  eta: 'Eta',
  theta: 'Theta',
  lambda: 'Lambda',
  mu: 'Mü',
  nu: 'Nü',
  rho: 'Rho',
  sigma: 'Sigma',
  Sigma: 'Summe',
  tau: 'Tau',
  phi: 'Phi',
  varphi: 'Phi',
  psi: 'Psi',
  omega: 'Omega',
  pi: 'Pi',
};

const TEX_WORDS: Record<string, string> = {
  cdot: ' mal ',
  times: ' mal ',
  div: ' geteilt durch ',
  leq: ' kleiner gleich ',
  le: ' kleiner gleich ',
  geq: ' größer gleich ',
  ge: ' größer gleich ',
  neq: ' ungleich ',
  approx: ' ungefähr ',
  pm: ' plus minus ',
  infty: ' unendlich ',
  rightarrow: ' daraus folgt ',
  Rightarrow: ' daraus folgt ',
  to: ' gegen ',
  sum: ' Summe ',
};

/** Einfache LaTeX-Formel → gesprochener Text, z. B. "\frac{l}{300}" → "l durch dreihundert". */
export function spokenTex(tex: string): string {
  // Dezimalkomma in LaTeX: 0{,}13
  let s = tex.replace(/{,}/g, ',');
  // Verschachtelte Brüche und Wurzeln von innen nach außen auflösen
  for (let i = 0; i < 5; i++) {
    s = s
      .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, ' $1 durch $2 ')
      .replace(/\\sqrt\{([^{}]*)\}/g, ' Wurzel aus $1 ')
      .replace(/\\(?:text|mathrm|mathit|mathbf|operatorname)\{([^{}]*)\}/g, '$1');
  }
  s = s
    .replace(/\^\{?2\}?/g, ' Quadrat ')
    .replace(/\^\{?3\}?/g, ' hoch drei ')
    .replace(/\^\{([^{}]*)\}/g, ' hoch $1 ')
    .replace(/\^(\S)/g, ' hoch $1 ')
    .replace(/_\{([^{}]*)\}/g, ' $1 ')
    .replace(/_(\S)/g, ' $1 ')
    .replace(/\\([A-Za-z]+)/g, (_, name: string) => GREEK[name] ?? TEX_WORDS[name] ?? ' ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\%/g, '%')
    .replace(/[{}]/g, ' ')
    .replace(/=/g, ' gleich ')
    .replace(/\+/g, ' plus ')
    .replace(/(?<=\s|^)-(?=\s)/g, ' minus ')
    .replace(/\*/g, ' mal ');
  return s;
}

/** Kartentext (Markdown, LaTeX, Kürzel) → Sprechtext. */
export function speechText(input: string): string {
  let s = replaceMath(input, (tex) => ` ${spokenTex(tex)} `);
  s = s
    // HTML-Reste und Bilder/Links aus Markdown
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Markdown-Auszeichnung
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/\*\*|__|[*`~]/g, '')
    .replace(/(?<![\p{L}\d])_|_(?![\p{L}\d])/gu, '')
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*$/gm, '')
    .replace(/\|/g, ', ');
  for (const [pattern, word] of ABBREVIATIONS) s = s.replace(pattern, word);
  s = s
    // Symbole
    .replace(/≥|>=/g, ' größer gleich ')
    .replace(/≤|<=/g, ' kleiner gleich ')
    .replace(/≈/g, ' ungefähr ')
    .replace(/≠/g, ' ungleich ')
    .replace(/±/g, ' plus minus ')
    .replace(/×|·/g, ' mal ')
    .replace(/→|⇒|->/g, ' daraus folgt ')
    .replace(/&/g, ' und ')
    .replace(/\s>\s/g, ' größer als ')
    .replace(/\s<\s/g, ' kleiner als ')
    .replace(/Ø/g, ' Durchmesser ')
    // Bereiche: "2-4", "2 – 4" → "2 bis 4"
    .replace(/(\d)\s?[-–—]\s?(?=\d)/g, '$1 bis ')
    // Einheiten direkt hinter Zahlen
    .replace(
      UNIT_AFTER_NUMBER,
      (_, digit: string, unit: string) => `${digit} ${UNIT_NAMES.get(unit)}`,
    )
    // Kürzel wie F30, EI90, C24: Buchstaben und Zahl trennen
    .replace(/\b([A-ZÄÖÜ]{1,4})(\d)/g, '$1 $2');
  // Großbuchstaben-Kürzel buchstabieren: "KG" → "K G"
  s = s.replace(/\b[A-ZÄÖÜ]{2,5}\b/g, (word) =>
    READ_AS_WORD.has(word) ? word : [...word].join(' '),
  );
  // Zahlen als Wörter ("KG 300" → "K G dreihundert"); Datumsangaben bleiben, die liest die
  // Sprachausgabe selbst richtig.
  s = s
    .replace(/(?<=^|[\s(])[-−](?=\d)/g, 'minus ')
    .replace(NUMBER_OR_DATE, (raw: string, date: string | undefined) =>
      date ? raw : spokenNumber(raw),
    );
  // Schrägstrich zwischen Wörtern: "Holz/Beton" → "Holz oder Beton"
  s = s.replace(/(?<=\p{L})\s?\/\s?(?=\p{L})/gu, ' oder ');
  return s
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .replace(/([.!?:;,])?\s*\n\s*/g, (_, mark: string | undefined) => `${mark ?? '.'} `)
    .replace(/\.{2,}/g, '.')
    .replace(/(?:\.\s*){2,}/g, '. ')
    .trim();
}

const NUMBER_OR_DATE =
  /(\b\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})?(?!\d))|(?<![\d,.])(?:\d{1,3}(?:\.\d{3})+(?!\d)|\d+(?:[,.]\d+)?)(?:,\d+)?(?!\d)/g;

export interface SpokenCard {
  key: string;
  question: string;
  answer: string;
}

function clozeText(front: string, filled: boolean): string {
  return parseCloze(front)
    .map((s) => (s.kind === 'text' ? s.text : filled ? s.answer : ' Lücke '))
    .join('');
}

/** Frage und Antwort einer Karte als Sprechtext. Bei MC nur die richtige Antwort. */
export function spokenCard(card: Card): SpokenCard {
  let question = card.front;
  let answer: string;
  switch (card.type) {
    case 'cloze':
      question = clozeText(card.front, false);
      answer = clozeText(card.front, true);
      break;
    case 'mc':
      answer = card.choices?.[typeof card.answer === 'number' ? card.answer : 0] ?? '';
      break;
    case 'tf':
      answer = card.answer === true ? 'Richtig.' : 'Falsch.';
      break;
    default:
      answer = card.back ?? '';
  }
  return { key: card.key, question: speechText(question), answer: speechText(answer) };
}
